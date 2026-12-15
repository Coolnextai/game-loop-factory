import { useEffect, useState, useRef, useLayoutEffect, type ReactNode } from 'react'
import {
  ChevronDown,
  MonitorPlay,
  Cable,
  Plus,
  CloudCheck,
  CloudOff,
  Download,
  Settings2,
  Pause,
  Play,
  Repeat2,
  LoaderCircle,
  ChevronRight,
  ArrowUpRight,
  ArrowLeft,
  X,
  Maximize2,
  Minimize2,
  Workflow,
  History,
  Check,
} from 'lucide-react'
import { MessageSquareText } from 'lucide-react'
import { Btn, IconBtn, Logo, message } from '../components/ui.tsx'
import { useStudio } from '../studio.tsx'
import { modes } from '../canvas/flow.ts'
import { modeIcon } from '../canvas/context.tsx'
import { take, letterSample } from '../tide/pilot.ts'
import { Player, type Start } from '../tide/Player.tsx'
import { type Axis, type Design, alone, playbooks, difference } from '../tide/design.ts'
import { type Request, type Node, graph, arity } from './plan.ts'
import {
  type Line,
  type Position,
  type Pulse,
  lineId,
  pause,
  resume,
  gate,
  approve,
  start,
  pending,
  complete,
  briefStatus,
  observe,
  revise,
  inStudio,
} from './line.ts'
import { recording } from './evidence.ts'
import { useWorkshop, Workshop, pages, pageIcons, type Page, type Dialog, type Custom } from './context.tsx'
import { installMedia } from '../tide/media.ts'
import { QuickProvider, useQuick } from './quickContext.tsx'
import { QuickEditor } from './QuickEditor.tsx'
import { edition } from './production.ts'
import { GameWindow } from './GameWindow.tsx'
import { Wiring } from './Wiring.tsx'
import { Board } from './Board.tsx'
import { nodeGroup, nodeNames } from './flowMap.ts'
import { Playback } from './Playback.tsx'
import { pairKeys, restorePair, remember, writePair } from './links.ts'
import { DesignRoom, WorldRoom } from './Rooms.tsx'
import { Evolution, RecordRoom } from './Evolution.tsx'
import { Parallel } from './Parallel.tsx'
import { Dialogs } from './Dialogs.tsx'
import preset from './example.json' with { type: 'json' }
import flightStudy from './wind.json' with { type: 'json' }
import study from './spire.json' with { type: 'json' }
import legacyCruise from './voyage.json' with { type: 'json' }
import studyCruise from './voyage74.json' with { type: 'json' }
import cruise from './voyage75.json' with { type: 'json' }
import { ProducerRail } from './ProducerRail.tsx'
import { LabRoom } from './LabRoom.tsx'
import { FunRoom } from './FunRoom.tsx'
import './studio.css'
import './rooms.css'
import './invent.css'
import './replication.css'
import './commonInput.css'
import './workspace.css'
export const voyage = cruise as unknown as Line
export const wind = flightStudy as unknown as Line
export const spire = study as unknown as Line
export const example = preset as unknown as Line
import { type LevelFocus, mainChoice } from './levels.ts'
import { labCompare, offersOf } from './concepts.ts'
import { designControl, recordControl } from './hypothesis.ts'
export function Pipeline({
  id,
  progress: pulses,
  initialRequest,
}: {
  id: string
  progress: Record<string, Pulse>
  initialRequest?: Partial<Request>
}) {
  const ui = useStudio()
  const [fork, setFork] = useState('')
  const [showCreation, openCreation] = useState(false)
  const code = useRef(fork || id)
  const query = new URLSearchParams(location.search)
  const source =
    id === 'voyage' && query.get('sample') === '73'
      ? (legacyCruise as unknown as Line)
      : id === 'voyage' && query.get('sample') === '74'
        ? (studyCruise as unknown as Line)
        : id === 'voyage'
          ? voyage
          : id === 'spire'
            ? spire
            : id === 'wind'
              ? wind
              : example
  // Rebuild the same controlled comparison from the bundled rules. This is
  // an in-memory example. Merely opening a review must not create a project.
  const [control] = useState(() => {
    if (!['spire', 'wind', 'voyage'].includes(id) || !/^([1-3])$/.test(query.get('control') || '')) return
    const a = offersOf(source)[Number(query.get('control')) - 1]?.d
    const b = a && designControl(source, a)
    return a && b ? recordControl(source, { a, b }) : undefined
  })
  const p = ui.w.pipeline?.projects.find(x => x.id === (fork || id)) || control || source
  const sample = p === source || p === control
  useLayoutEffect(() => {
    void installMedia(p.media).catch(() => ui.toast('自定义场景未能解码，已保留内置背景。'))
  }, [p.id, p.media])
  const first = query.get('view') || query.get('focus') || (control ? 'fun' : 'canvas')
  const creating =
    query.get('create') === 'tide' ||
    (sample &&
      id === 'spire' &&
      !query.has('showcase') &&
      !query.has('view') &&
      !query.has('project') &&
      !query.has('play') &&
      !ui.w.pipeline?.projects.length)
  const [small, narrow] = useState(() => matchMedia('(max-width: 899px)').matches)
  const [dock, toggle] = useState(() => {
    if (creating) return true
    try {
      const k = localStorage.getItem('pf-rail')
      if (k !== null) return k === 'open'
    } catch {}
    return p !== example
  })
  const [overlay, setOverlay] = useState(creating)
  const [composing, draft] = useState(creating)
  const [draftFocus, seeDraft] = useState<import('./context.tsx').DraftFocus>()
  const [conversation, prompt] = useState<{ i: number; value?: string }>({
    i: creating ? 1 : 0,
    value: initialRequest?.brief,
  })
  const [materialDraft, stageMaterial] = useState<import('./context.tsx').MaterialDraft>()
  const [level, setLevel] = useState<LevelFocus>({})
  const [index, chooseProposal] = useState(() =>
    Math.min(
      (offersOf(p).length || 1) - 1,
      Math.max(
        0,
        Number.parseInt(query.get('idea') || query.get('control') || String(mainChoice(p) + 1)) - 1 || 0,
      ),
    ),
  )
  const rail = small ? overlay : dock
  const drawer = rail && small
  function toggleRail(visible = !rail) {
    if (small) setOverlay(visible)
    else {
      toggle(visible)
      try {
        localStorage.setItem('pf-rail', visible ? 'open' : 'closed')
      } catch {}
    }
  }
  function talk(value?: string) {
    seeDraft(undefined)
    draft(false)
    if (composing) remember(q => q.delete('create'))
    open(undefined)
    toggleRail(true)
    prompt(x => ({ i: x.i + 1, value }))
  }
  function pick(k: number) {
    chooseProposal(k)
    setLevel(l => ({ segment: l.segment, preview: true }))
    if (view === 'lab' || view === 'fun')
      remember(q => {
        if (k > 0) q.set('idea', String(k + 1))
        else q.delete('idea')
      })
  }
  useEffect(() => {
    const m = matchMedia('(max-width: 899px)')
    const reflow = () => {
      narrow(m.matches)
      setOverlay(false)
    }
    m.addEventListener('change', reflow)
    return () => m.removeEventListener('change', reflow)
  }, [])
  const [view, setView] = useState<Page>(Object.hasOwn(pages, first) ? (first as Page) : 'canvas')
  const [inspection, setInspection] = useState<import('./line.ts').ReviewFocus | undefined>(() =>
    view === 'fun' && query.has('pa') && query.has('pb')
      ? { left: query.get('pa')!, right: query.get('pb')!, fixed: query.get('fixed') === '1' }
      : view === 'fun' && sample
        ? control?.protocols?.[0]
        : undefined,
  )
  const writeTest = (focus: import('./line.ts').ReviewFocus) =>
    remember(q => {
      q.set('pa', focus.left)
      q.set('pb', focus.right)
      if (focus.fixed) q.set('fixed', '1')
      else q.delete('fixed')
    })
  function chooseTest(focus: import('./line.ts').ReviewFocus, stay = false) {
    if (!stay) go('fun')
    setInspection(focus)
    writeTest(focus)
  }
  const [item, select] = useState<Node>(
    graph(p.order).find(x => x.id === query.get('item'))?.id || (view === 'assets' ? 'narrative' : p.d.main),
  )
  const [custom, setCustom] = useState<Custom | undefined>(() => {
    if (view === 'parallel') return restorePair(p, query)
  })
  const [review, setReview] = useState(
    view === 'canvas' && query.get('review') === '1' && !p.job && p.events.some(e => e.stage),
  )
  const [popup, open] = useState<Dialog | undefined>(() => {
    const panel = query.get('panel')
    if (!review && !query.has('play') && (panel === 'order' || panel === 'tasks' || panel === 'logs'))
      return panel
  })
  const [defaults, prime] = useState<Partial<Request> | undefined>(initialRequest)
  const [parameters, setParameters] = useState<import('./previewPlan.ts').AdvancedPlan>()
  const [player, preview] = useState<Start | undefined>(() => {
    if (query.get('play') === 'tide') return { d: p.d, title: p.q.title }
    if (!p.job && query.get('play') === 'letter') return letterSample(p.d)
    if (!p.job && query.get('play') === 'port') {
      const t = take(p.d)
      const e = t.game.logs.find(x => x.kind === 'choice' && x.note.startsWith('星落港'))
      if (e)
        return { d: p.d, title: '渡口选路', prefix: t.trace.slice(0, e.at - 1), seed: t.seed, hands: true }
    }
    return undefined
  })
  const progress = pulses[p.id]
  const live = p.job && p.job.token === progress?.token ? progress : undefined
  const done = live?.done || p.deliveries
  const d = live?.design || p.d
  const making = !!p.job
  const halt = gate(p),
    candidate = pending(p)
  const request = complete(p)
  const label = making
    ? '暂停'
    : p.paused
      ? '继续制作'
      : halt === 'mix'
        ? p.order.workflow === 'staged'
          ? '确认核心玩法'
          : '确认玩法组合'
        : halt === 'trial'
          ? '确认切片复测'
          : halt === 'box'
            ? '确认白模'
            : candidate
              ? '审核候选'
              : request
                ? p.q.mode === 'auto'
                  ? '再进化一轮'
                  : '发起复验'
                : p.q.mode === 'pro'
                  ? '执行下一步'
                  : '开始制作'
  function url(page: Page, node?: Node, key = code.current, pair?: Custom) {
    try {
      const u = new URL(location.href)
      for (const k of [
        'item',
        'focus',
        'create',
        'round',
        'axis',
        'candidate',
        'play',
        'view',
        'review',
        'stage',
        'from',
        'panel',
        'idea',
        'pa',
        'pb',
        'fixed',
        ...pairKeys,
      ])
        u.searchParams.delete(k)
      if (page !== 'canvas') u.searchParams.delete('bench')
      if (!control || key !== id) u.searchParams.delete('control')
      u.searchParams.set('showcase', key)
      if (page !== 'canvas' || !!control) u.searchParams.set('view', page)
      if (node) u.searchParams.set('item', node)
      // Record the chosen comparison atomically. Only timeline scrubbing is debounced.
      if (page === 'parallel' && pair) writePair(u.searchParams, pair)
      if ((page === 'lab' || page === 'fun') && index > 0) u.searchParams.set('idea', String(index + 1))
      history.replaceState(null, '', u)
    } catch {}
  }
  function dialog(name?: Dialog) {
    open(name)
    if (name !== 'new') setParameters(undefined)
    if (name && review) {
      setReview(false)
      url(view)
    }
    if (!name && !composing && query.get('create')) url(view)
    remember(q => {
      if (name === 'tasks' || name === 'order' || name === 'logs') q.set('panel', name)
      else q.delete('panel')
    })
  }
  function go(page: Page, node?: Node, comparison?: Custom) {
    if (composing) {
      draft(false)
      prompt(x => ({ i: x.i + 1 }))
    }
    setOverlay(false)
    open(undefined)
    setReview(false)
    setView(page)
    if (page !== 'fun' || view !== 'fun') setInspection(undefined)
    const pair = comparison ?? (page === 'parallel' && view === 'lab' ? labCompare(p, index) : undefined)
    setCustom(pair)
    if (node) select(node)
    else if (page === 'mechanics') select(p.d.main)
    else if (page === 'assets') select('narrative')
    url(page, node, code.current, pair)
    if (page === 'fun' && view === page && inspection) writeTest(inspection)
  }
  function inspect(n: Node) {
    if (n === 'producer') dialog('order')
    else if (arity(n) || n === 'mix') go('mechanics', n)
    else if (n === 'trial') go('parallel')
    else if (n === 'rsi') go('rsi')
    else go('assets', n)
  }
  function compare(cfg: Custom) {
    go('parallel', undefined, cfg)
  }
  function reviewRound(round: number, axis?: Axis, index?: number) {
    go('rsi')
    try {
      const u = new URL(location.href)
      u.searchParams.set('round', String(round))
      if (axis) u.searchParams.set('axis', axis)
      if (index) u.searchParams.set('candidate', String(index))
      history.replaceState(null, '', u)
    } catch {}
  }
  function fresh(q?: Partial<Request>) {
    if (!composing && (view !== 'canvas' || review)) go('canvas')
    seeDraft(undefined)
    prime(q)
    dialog()
    draft(true)
    remember(q => q.set('create', 'tide'))
    toggleRail(true)
    prompt(x => ({ i: x.i + 1, value: q?.brief || '' }))
  }
  function advanced(plan: import('./previewPlan.ts').AdvancedPlan) {
    setParameters(plan)
    dialog('new')
  }
  function play(o: Partial<Start> = {}) {
    preview({
      title: p.q.title,
      d,
      ...o,
      blockoutOnly: !!o.white && (!!o.rehearsal || (!composing && !done.build)),
    })
  }
  function write(value: Line) {
    ui.workspace(w => {
      const xs = w.pipeline?.projects || []
      const items = xs.some(t => t.id === value.id)
        ? xs.map(x => (x.id === value.id ? value : x))
        : [value, ...xs]
      return { ...w, pipeline: { selected: value.id, projects: items } }
    })
  }
  function update(fn: (p: Line) => Line) {
    try {
      const proposed = fn(p)
      if (proposed === p) return true
      const value: Line = proposed.job && !p.job ? { ...proposed, studio: true } : proposed
      if (sample) {
        const v = { ...value, id: lineId() }
        write(v)
        code.current = v.id
        setFork(v.id)
        const before = new URLSearchParams(location.search)
        url(view, item, v.id, custom)
        if (view === 'fun')
          remember(q => {
            for (const k of ['pa', 'pb', 'fixed']) if (before.has(k)) q.set(k, before.get(k)!)
          })
      } else write(value)
      return true
    } catch (e) {
      ui.toast(message(e))
      return false
    }
  }
  function insert(x: Line) {
    write(inStudio(x))
    dialog()
    ui.pipeline(x.id)
  }
  function step() {
    if (making) return void update(x => pause(x, live))
    if (p.paused) return void update(resume)
    if (halt) return void update(approve)
    if (candidate) return go('rsi')
    update(b => start(b, request ? { limit: 1 } : {}))
  }
  function run(pin?: Axis) {
    update(b => start(b, { kind: 'study', limit: 1, pin }))
  }
  function stage(design: Design, test = false) {
    if (!difference(p.d, design).length) return true
    if (test) {
      if (update(b => start(b, { kind: 'study', trial: design, limit: 1 }))) {
        go('rsi')
        return true
      }
      return false
    }
    const saved = update(b => {
      const next = revise(b, design)
      return b.q.mode === 'pro' ? next : start(next)
    })
    if (saved) {
      go('canvas')
      ui.toast(
        p.q.mode === 'pro' ? '已更新设计，受影响的下游节点等待构建。' : '保留原版，按新设计重新验证下游。',
      )
    }
    return saved
  }
  useEffect(() => {
    document.title = composing ? '新建需求 · Playfold' : p.q.title + ' · 制作管线 · Playfold'
  }, [p.q.title, composing])
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      if (drawer && e.key === 'Escape' && !popup && !player && !e.isComposing) {
        e.preventDefault()
        toggleRail(false)
        return
      }
      if (drawer) return
      if (
        player ||
        popup ||
        e.isComposing ||
        (e.target as Element)?.closest('textarea,input:not([type=range]),select,[contenteditable]')
      )
        return
      if (composing) {
        if (e.key === 'Escape') {
          e.preventDefault()
          if (draftFocus) seeDraft(undefined)
        }
        return
      }
      if (e.key === 'Escape' && review) {
        go('canvas')
        return
      }
      if (review) return
      if (e.key === 'Escape' && view !== 'canvas') {
        e.preventDefault()
        go('canvas')
      }
      if (e.code === 'Enter' && (e.metaKey || e.ctrlKey) && view === 'canvas') {
        e.preventDefault()
        step()
      }
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  })
  return (
    <Workshop.Provider
      value={{
        p,
        d,
        live,
        done,
        materialDraft: materialDraft?.project === p.id ? materialDraft : undefined,
        stageMaterial,
        view,
        item,
        popup,
        go,
        inspection,
        chooseTest,
        showCreation,
        openCreation,
        dialog,
        review,
        rewind: () => {
          go('canvas')
          remember(q => q.set('review', '1'))
          setReview(true)
        },
        inspect,
        reviewRound,
        compare,
        custom,
        play,
        step,
        label,
        actionable: making || !!p.paused || !!candidate || !!halt || !request,
        update,
        insert,
        fresh,
        defaults,
        parameters,
        run,
        stage,
        sample,
        rail,
        drawer,
        composing,
        draftFocus,
        seeDraft,
        conversation,
        toggleRail,
        talk,
        advanced,
        index,
        pick,
        level,
        setLevel,
        pausedUI: !!player || !!popup || drawer,
        single: v => play({ title: playbooks[v].name, d: alone(d, v), entry: { room: 1, solo: true } }),
      }}
    >
      <QuickProvider>
        <div className="fl-studio pf-studio">
          <div className="fl-shell pf-shell" inert={!!player || !!popup}>
            <Header />
            <div className={'pf-deskline' + (rail ? ' rail-open' : '') + (drawer ? ' rail-drawer' : '')}>
              {drawer && (
                <button
                  aria-label="关闭对话抽屉"
                  className="pf-chatShade"
                  onClick={() => toggleRail(false)}
                />
              )}
              <ProducerRail />
              {!composing && <Workspace error={ui.error} />}
            </div>
          </div>
          {popup && !player && <Dialogs which={popup} key={popup} />}
          {player && (
            <Player
              start={player}
              onBack={() => {
                preview(undefined)
                if (query.has('play')) url(view, item)
              }}
              onSubmit={
                p.job || composing || player.rehearsal
                  ? undefined
                  : (g, trace, entry, axis, note) =>
                      update(b => observe(b, recording(g, trace, entry, axis, note)))
              }
            />
          )}
        </div>
      </QuickProvider>
    </Workshop.Provider>
  )
}
const destinations = {
  lab: { node: 'design', task: '规则试验' },
  mechanics: { node: 'design', task: '玩法组合' },
  parallel: { node: 'trial', task: '双屏试玩' },
  fun: { node: 'trial', task: '玩家盲测' },
  rsi: { node: 'rsi', task: '进化依据' },
  versions: { node: 'build', task: '版本与反馈' },
} as const satisfies Record<Exclude<Page, 'canvas' | 'assets'>, { node: Position; task: string }>

// A detail view expands inside the studio. The canvas stays mounted so that
// its pan, zoom, selected proposal, local playhead and scroll position survive.
type Surface = 'game' | 'graph' | 'wires'
function Workspace({ error }: { error?: string }) {
  const quick = useQuick()
  const { view, item, p, popup, drawer, review, dialog, go, custom, sample, showCreation } = useWorkshop()
  const [panel, setPanel] = useState<Surface | undefined>(() => {
    const mode = new URLSearchParams(location.search).get('surface')
    return mode === 'game' || mode === 'graph' || mode === 'wires' ? mode : undefined
  })
  const surface: Surface =
    panel === 'wires' && p.q.mode !== 'pro'
      ? 'graph'
      : panel || ((!sample || p.id === voyage.id) && p.q.mode === 'auto' ? 'game' : 'graph')
  function switchTo(v: Surface) {
    quick.close(false)
    setPanel(v)
    remember(q => q.set('surface', v))
  }
  useEffect(() => {
    if (showCreation && panel === 'wires') switchTo('graph')
  }, [showCreation])
  useEffect(() => {
    if (panel === 'wires' && p.q.mode !== 'pro') switchTo(p.q.mode === 'auto' ? 'game' : 'graph')
  }, [p.q.mode])
  const [wide, expand] = useState(false)
  const detail =
    view === 'canvas' || review
      ? undefined
      : view === 'assets'
        ? { node: nodeGroup(item), task: graph(p.order).find(x => x.id === item)?.name }
        : destinations[view]
  const visible = !!detail
  const trigger = useRef<HTMLElement | null>(null)
  const back = useRef<HTMLButtonElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const restore = () => go('canvas')
  const Icon = pageIcons[view]
  useLayoutEffect(() => {
    if (!visible) {
      expand(false)
      const button = trigger.current
      if (button?.isConnected && !button.closest('[inert]')) button.focus({ preventScroll: true })
      trigger.current = null
    }
  }, [visible])
  useLayoutEffect(() => {
    if (visible && !drawer && !popup) {
      back.current?.focus({ preventScroll: true })
      if (scroll.current) scroll.current.scrollTop = 0
    }
  }, [view, visible])
  return (
    <main
      className="pf-area pf-workbench"
      aria-label="创作台"
      data-detail={visible ? view : undefined}
      inert={drawer}
    >
      <div
        className="pf-maplayer"
        inert={visible}
        aria-hidden={visible || undefined}
        onClickCapture={e => {
          if (visible || !(e.target instanceof Element)) return
          const target = e.target.closest<HTMLElement>('button')
          trigger.current = target
          // A local selection is not a detail opener. Ignore it if the user
          // subsequently opens a detail via a producer message instead.
          requestAnimationFrame(() => {
            if (target && !target.closest('[inert]') && trigger.current === target) trigger.current = null
          })
        }}
      >
        {!review && <Tools surface={surface} switchTo={switchTo} />}
        {error && (
          <button className="pf-alert" onClick={() => dialog('storage')}>
            <CloudOff />
            保存异常 · {error}
          </button>
        )}
        {p.issue && !p.job && (
          <button className="pf-alert" onClick={() => dialog('tasks')}>
            {p.issue}
            <ChevronRight />
          </button>
        )}
        <div className="pf-main pf-canvas">
          {review ? (
            <Playback />
          ) : surface === 'game' ? (
            <GameWindow full={() => switchTo('graph')} obscured={visible} />
          ) : surface === 'wires' ? (
            <Wiring />
          ) : (
            <Board focus={wide ? undefined : detail?.node} />
          )}
        </div>
        {!review && !visible && surface !== 'game' && quick.active && (
          <div className="qe-floating">
            <QuickEditor />
          </div>
        )}
      </div>
      {detail && (
        <div className={'pf-focus' + (wide ? ' is-wide' : '')} data-node={detail.node}>
          <button className="pf-shade" tabIndex={-1} aria-label="收起节点详情" onClick={restore} />
          <section className="pf-inspector" aria-label={pages[view] + '详情'} role="region">
            <header className="pf-focusbar">
              <button ref={back} className="pf-canvas-back" onClick={restore}>
                <ArrowLeft />
                <span>返回画布</span>
              </button>
              <div className="pf-context">
                <Icon />
                <b>{nodeNames[detail.node]}</b>
                {detail.task && detail.task !== nodeNames[detail.node] && (
                  <>
                    <ChevronRight />
                    <span>{detail.task}</span>
                  </>
                )}
              </div>
              <IconBtn
                className="pf-expand"
                label={wide ? '还原节点窗口' : '放大节点窗口'}
                aria-pressed={wide}
                onClick={() => expand(v => !v)}
              >
                {wide ? <Minimize2 /> : <Maximize2 />}
              </IconBtn>
              <IconBtn label="关闭节点详情" onClick={restore}>
                <X />
              </IconBtn>
            </header>
            <div className={'pf-main pf-' + view}>
              <div className="pf-scroll" ref={scroll} key={view}>
                {view === 'lab' ? (
                  <LabRoom />
                ) : view === 'fun' ? (
                  <FunRoom />
                ) : view === 'mechanics' ? (
                  <DesignRoom />
                ) : view === 'assets' ? (
                  <WorldRoom />
                ) : view === 'parallel' ? (
                  <Parallel key={JSON.stringify(custom)} />
                ) : view === 'rsi' ? (
                  <Evolution />
                ) : (
                  <RecordRoom />
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}
function Header() {
  const { dialog, p, fresh, rail, toggleRail, composing, talk } = useWorkshop()
  const { error, saveStatus, boot, pipeline, w } = useStudio()
  const firstProject =
    !w.pipeline?.projects.length && p !== voyage && !new URLSearchParams(location.search).has('showcase')
  const Mode = modeIcon[p.q.mode]
  return (
    <header className="fl-top pf-top">
      <div className="fl-brand">
        <button
          className="pf-rail-switch"
          aria-label={rail ? '收起制作人对话' : '展开制作人对话'}
          aria-expanded={rail}
          title="AI 制作人"
          onClick={() => toggleRail()}
        >
          <MessageSquareText />
        </button>
        <Logo />
        <span className="pf-workname">创作台</span>
        <i />
        {composing ? (
          <button className="fl-name" title="返回原项目" onClick={() => talk()}>
            <b>新建需求</b>
          </button>
        ) : (
          <>
            <button
              className="fl-name"
              onClick={() => dialog('projects')}
              aria-label={'切换项目 · ' + p.q.title}
            >
              <b>{p.q.title}</b>
              <ChevronDown />
            </button>
            <IconBtn label="新建需求" className="fl-add" onClick={() => fresh()}>
              <Plus />
            </IconBtn>
            <button
              className={'fl-saved' + (error ? ' issue' : '')}
              title={boot.mode + ' · ' + saveStatus}
              onClick={() => dialog('storage')}
            >
              {error || boot.mode === '内存' ? (
                <CloudOff />
              ) : saveStatus === '保存中' ? (
                <LoaderCircle className="spin" />
              ) : (
                <CloudCheck />
              )}
              <span>{saveStatus}</span>
            </button>
          </>
        )}
      </div>
      <div className="fl-head-actions">
        {composing ? (
          firstProject ? (
            <Btn onClick={() => pipeline('voyage')} aria-label="试玩双船样例">
              试玩样例
            </Btn>
          ) : (
            <Btn onClick={() => talk()} aria-label="退出新建需求">
              返回项目
            </Btn>
          )
        ) : (
          <button className="fl-mode" aria-label={modes[p.q.mode]} onClick={() => dialog('modes')}>
            <Mode />
            <span>{modes[p.q.mode]}</span>
            <ChevronDown />
          </button>
        )}
        <IconBtn label="制作设置" className="pf-config" onClick={() => dialog('settings')}>
          <Settings2 />
        </IconBtn>
        {!composing && (
          <Btn
            icon={<Download />}
            aria-label="导出项目"
            className="fl-export pf-export"
            onClick={() => dialog('export')}
          >
            <span>导出</span>
          </Btn>
        )}
      </div>
    </header>
  )
}
export function Action() {
  const { p, label, step } = useWorkshop()
  const Icon = p.job ? Pause : pending(p) ? ArrowUpRight : gate(p) ? Check : complete(p) ? Repeat2 : Play
  return (
    <Btn
      className="pf-action"
      onClick={step}
      kind={p.job || !complete(p) || pending(p) ? 'primary' : 'normal'}
      icon={<Icon />}
    >
      {label}
    </Btn>
  )
}
function Tools({ surface, switchTo }: { surface: Surface; switchTo: (s: Surface) => void }) {
  const { p, dialog, live, done, sample, fresh, actionable } = useWorkshop()
  const tasks = graph(p.order)
  const finished = !!done.trial && !p.job && !gate(p) && !pending(p) && !p.issue
  const status =
    live?.status ||
    (finished
      ? p.book?.issued && p.book.edition === edition(p)
        ? '本地生产'
        : '切片待验收'
      : briefStatus(p))
  return (
    <section className="pf-toolbar" aria-label="制作进度">
      <button className="pf-count" onClick={() => dialog('tasks')} title={status}>
        {p.job ? <LoaderCircle className="spin" /> : <Workflow />}
        <b>制作管线</b>
        <span>
          {Object.keys(done).length} / {tasks.length}
        </span>
        <ChevronRight />
      </button>
      <div className="pf-status" role="status" aria-live="polite">
        <span>{sample ? '内置样板 · ' + status : actionable || finished ? status : ''}</span>
        {live && live.tests > 0 && <strong>{live.tests} 次测试</strong>}
      </div>
      <div className="pf-tools">
        {p.q.mode === 'pro' && (
          <button
            className="gw-switch"
            aria-label={surface === 'wires' ? '返回管线全图' : '编辑连线'}
            title={surface === 'wires' ? '返回管线全图' : '编辑连线'}
            aria-pressed={surface === 'wires'}
            onClick={() => switchTo(surface === 'wires' ? 'graph' : 'wires')}
          >
            <Cable />
            <span>{surface === 'wires' ? '管线全图' : '编辑连线'}</span>
          </button>
        )}
        <button
          className="gw-switch"
          aria-label={surface === 'game' ? '管线全图' : '游戏窗口'}
          title={surface === 'game' ? '管线全图' : '游戏窗口'}
          onClick={() => switchTo(surface === 'game' ? 'graph' : 'game')}
        >
          {surface === 'game' ? <Workflow /> : <MonitorPlay />}
          <span>{surface === 'game' ? '管线全图' : '游戏窗口'}</span>
        </button>
        <button className="pf-history" aria-label="制作记录" onClick={() => dialog('logs')}>
          <History />
          <span>制作记录</span>
        </button>
        {sample ? (
          <Btn className="pf-create" kind="primary" icon={<Plus />} onClick={() => fresh()}>
            新建需求
          </Btn>
        ) : (
          actionable && <Action />
        )}
      </div>
    </section>
  )
}
export function Section({
  title,
  sub,
  extra,
  children,
}: {
  title: string
  sub?: string
  extra?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="pf-section">
      <header>
        <div>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {extra}
      </header>
      {children}
    </section>
  )
}
