import { useEffect, useState, useRef, type ReactNode } from 'react'
import {
  ChevronDown,
  Plus,
  CloudCheck,
  CloudOff,
  Download,
  Settings2,
  Pause,
  Play,
  Repeat2,
  LoaderCircle,
  ListChecks,
  ChevronRight,
  ArrowUpRight,
  Sparkles,
  Workflow,
  History,
  Cloud,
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
  type Pulse,
  lineId,
  head,
  pause,
  resume,
  gate,
  approve,
  ready,
  start,
  pending,
  complete,
  briefStatus,
  observe,
  revise,
} from './line.ts'
import { recording } from './evidence.ts'
import { useWorkshop, Workshop, pages, pageIcons, type Page, type Dialog, type Custom } from './context.tsx'
import { Board } from './Board.tsx'
import { Playback } from './Playback.tsx'
import { pairKeys, restorePair, remember, writePair } from './links.ts'
import { DesignRoom, WorldRoom } from './Rooms.tsx'
import { Evolution, RecordRoom } from './Evolution.tsx'
import { Parallel } from './Parallel.tsx'
import { Dialogs } from './Dialogs.tsx'
import preset from './example.json' with { type: 'json' }
import flightStudy from './wind.json' with { type: 'json' }
import study from './spire.json' with { type: 'json' }
import { ProducerRail } from './ProducerRail.tsx'
import { LabRoom } from './LabRoom.tsx'
import { FunRoom } from './FunRoom.tsx'
import './studio.css'
import './rooms.css'
import './invent.css'
import './replication.css'
import './commonInput.css'
export const wind = flightStudy as unknown as Line
export const spire = study as unknown as Line
export const example = preset as unknown as Line
import { activeLab, labCompare, offersOf } from './concepts.ts'
import { designControl, recordControl } from './hypothesis.ts'
const top: Page[] = ['canvas', 'lab', 'parallel', 'fun', 'rsi', 'versions'],
  sub: Page[] = ['canvas', 'mechanics', 'assets']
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
  const code = useRef(fork || id)
  const query = new URLSearchParams(location.search)
  const source = id === 'spire' ? spire : id === 'wind' ? wind : example
  // Rebuild the same controlled comparison from the bundled rules. This is
  // an in-memory example. Merely opening a review must not create a project.
  const [control] = useState(() => {
    if (!['spire', 'wind'].includes(id) || !/^([1-3])$/.test(query.get('control') || '')) return
    const a = offersOf(source)[Number(query.get('control')) - 1]?.d
    const b = a && designControl(source, a)
    return a && b ? recordControl(source, { a, b }) : undefined
  })
  const p = ui.w.pipeline?.projects.find(x => x.id === (fork || id)) || control || source
  const sample = p === source || p === control
  const first =
    query.get('view') ||
    query.get('focus') ||
    (control ? 'fun' : source !== example && sample && !query.has('create') ? 'lab' : 'canvas')
  const creating = query.get('create') === 'tide'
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
  const [index, chooseProposal] = useState(() =>
    Math.min(
      (activeLab(p)?.options.length || 1) - 1,
      Math.max(0, Number.parseInt(query.get('idea') || query.get('control') || '1') - 1 || 0),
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
  const [review, setReview] = useState(query.get('review') === '1' && !p.job && p.events.some(e => e.stage))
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
        ? '确认玩法组合'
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
  function url(page: Page, node?: Node, key = code.current) {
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
      if (!control || key !== id) u.searchParams.delete('control')
      u.searchParams.set('showcase', key)
      if (page !== 'canvas' || key === 'spire' || key === 'wind') u.searchParams.set('view', page)
      if (node) u.searchParams.set('item', node)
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
  function go(page: Page, node?: Node) {
    if (composing) {
      draft(false)
      prompt(x => ({ i: x.i + 1 }))
    }
    setOverlay(false)
    open(undefined)
    setReview(false)
    setView(page)
    if (page !== 'fun' || view !== 'fun') setInspection(undefined)
    setCustom(page === 'parallel' && view === 'lab' ? labCompare(p, index) : undefined)
    if (node) select(node)
    else if (page === 'mechanics') select(p.d.main)
    else if (page === 'assets') select('narrative')
    url(page, node)
    if (page === 'fun' && view === page && inspection) writeTest(inspection)
    document.querySelector('.pf-scroll')?.scrollTo(0, 0)
  }
  function inspect(n: Node) {
    if (n === 'producer') dialog('order')
    else if (arity(n) || n === 'mix') go('mechanics', n)
    else if (n === 'trial') go('parallel')
    else if (n === 'rsi') go('rsi')
    else go('assets', n)
  }
  function compare(cfg: Custom) {
    go('parallel')
    setCustom(cfg)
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
    preview({ title: p.q.title, d, ...o })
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
      const value = fn(p)
      if (value === p) return true
      if (sample) {
        const v = { ...value, id: lineId() }
        write(v)
        code.current = v.id
        setFork(v.id)
        const before = new URLSearchParams(location.search)
        url(view, item, v.id)
        if (view === 'fun')
          remember(q => {
            for (const k of ['pa', 'pb', 'fixed']) if (before.has(k)) q.set(k, before.get(k)!)
          })
        if (view === 'parallel' && custom) remember(q => writePair(q, custom))
      } else write(value)
      return true
    } catch (e) {
      ui.toast(message(e))
      return false
    }
  }
  function insert(x: Line) {
    write(x)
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
        (e.target as Element)?.closest('textarea,input,select,[contenteditable]')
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
        view,
        item,
        popup,
        go,
        inspection,
        chooseTest,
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
        pausedUI: !!player || !!popup || drawer,
        single: v => play({ title: playbooks[v].name, d: alone(d, v), entry: { room: 1, solo: true } }),
      }}
    >
      <div className="fl-studio pf-studio">
        <div className="fl-shell pf-shell" inert={!!player || !!popup}>
          <Header />
          <div className={'pf-deskline' + (rail ? ' rail-open' : '') + (drawer ? ' rail-drawer' : '')}>
            {drawer && (
              <button aria-label="关闭对话抽屉" className="pf-chatShade" onClick={() => toggleRail(false)} />
            )}
            <ProducerRail />
            {!composing && (
              <div className="pf-area" inert={drawer}>
                {sub.includes(view) && !review && <Tools />}
                {ui.error && (
                  <button className="pf-alert" onClick={() => dialog('storage')}>
                    <CloudOff />
                    保存异常 · {ui.error}
                  </button>
                )}
                {p.issue && !p.job && (
                  <button className="pf-alert" onClick={() => dialog('tasks')}>
                    {p.issue}
                    <ChevronRight />
                  </button>
                )}
                <main className={'pf-main pf-' + view}>
                  {view === 'canvas' ? (
                    review ? (
                      <Playback />
                    ) : (
                      <Board />
                    )
                  ) : (
                    <div className="pf-scroll" key={view}>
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
                  )}
                </main>
              </div>
            )}
          </div>
          <Nav mobile />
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
              p.job || composing
                ? undefined
                : (g, trace, entry, axis, note) =>
                    update(b => observe(b, recording(g, trace, entry, axis, note)))
            }
          />
        )}
      </div>
    </Workshop.Provider>
  )
}
function Nav({ mobile = false }: { mobile?: boolean }) {
  const { go, view, p, composing, draftFocus, seeDraft, toggleRail, drawer } = useWorkshop()
  const current = composing
    ? draftFocus?.kind === 'tasks'
      ? draftFocus.node === 'rsi'
        ? 'rsi'
        : 'canvas'
      : draftFocus?.kind || 'canvas'
    : view
  const switchPage = (k: Page) => {
    if (!composing) return go(k)
    if (drawer) toggleRail(false)
    if (k === 'lab' || k === 'fun' || k === 'parallel') seeDraft({ kind: k })
    else if (k === 'rsi') seeDraft({ kind: 'tasks', node: 'rsi' })
    else seeDraft()
  }
  return (
    <nav className={'fl-nav ' + (mobile ? 'fl-footnav' : '')} aria-label="主导航">
      {top.map(k => {
        const Icon = pageIcons[k]
        return (
          <button
            key={k}
            onClick={() => switchPage(k)}
            disabled={composing && k === 'versions'}
            title={composing && k === 'versions' ? '立项后可查看版本' : undefined}
            aria-current={current === k || (k === 'canvas' && sub.includes(current)) ? 'page' : undefined}
          >
            <Icon />
            {k === 'canvas'
              ? '创作台'
              : mobile && k === 'lab'
                ? '实验室'
                : mobile && k === 'fun'
                  ? '评审'
                  : mobile && k === 'rsi'
                    ? '进化'
                    : mobile && k === 'parallel'
                      ? '平行试玩'
                      : pages[k]}
            {k === 'rsi' && !composing && p.job && <i />}
          </button>
        )
      })}
    </nav>
  )
}
function Header() {
  const { dialog, p, fresh, rail, toggleRail, composing, talk } = useWorkshop()
  const { error, saveStatus, boot } = useStudio()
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
      <Nav />
      <div className="fl-head-actions">
        {composing ? (
          <Btn onClick={() => talk()} aria-label="退出新建需求">
            返回项目
          </Btn>
        ) : (
          <button className="fl-mode" onClick={() => dialog('modes')}>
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
  const Icon = p.job ? Pause : pending(p) ? ArrowUpRight : complete(p) ? Repeat2 : gate(p) ? Check : Play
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
function Tools() {
  const { view, go, p, dialog, live, done, sample, fresh, review } = useWorkshop()
  const tasks = graph(p.order)
  const status = live?.status || briefStatus(p)
  return (
    <section className="pf-toolbar">
      <button className="pf-count" onClick={() => dialog('tasks')} title={status}>
        {p.job ? <LoaderCircle className="spin" /> : <Workflow />}
        <b>制作管线</b>
        <span>
          {Object.keys(done).length} / {tasks.length}
        </span>
        <ChevronRight />
      </button>
      <div className="pf-pages">
        {sub.map(k => {
          const Icon = pageIcons[k]
          return (
            <button key={k} onClick={() => go(k)} aria-pressed={k === view}>
              <Icon />
              {k === 'canvas' ? '全管线' : pages[k]}
            </button>
          )
        })}
      </div>
      <div className="pf-tools">
        <button className="pf-history" aria-label="制作记录" onClick={() => dialog('logs')}>
          <History />
          <span>制作记录</span>
        </button>
        {review ? (
          <Btn kind="normal" onClick={() => go('canvas')}>
            退出回看
          </Btn>
        ) : sample ? (
          <Btn className="pf-create" kind="primary" icon={<Plus />} onClick={() => fresh()}>
            新建需求
          </Btn>
        ) : (
          <Action />
        )}
      </div>
    </section>
  )
}
export function Status() {
  const { live, p, sample, dialog, done, inspect } = useWorkshop()
  const held = gate(p)
  const next = ready(p)[0]
  const status = live?.status || briefStatus(p)
  return (
    <div className={'pf-status' + (p.job ? ' pf-busy' : '')} aria-live="polite">
      <button onClick={() => (held ? inspect(held) : dialog('tasks'))} title={status}>
        {p.job ? (
          <LoaderCircle className="spin" />
        ) : held ? (
          <ListChecks />
        ) : sample ? (
          <Sparkles />
        ) : head(p) ? (
          <CloudCheck />
        ) : (
          <Cloud />
        )}
        <span>
          {sample
            ? '内置样板'
            : p.paused
              ? '已暂停'
              : p.job
                ? status
                : held
                  ? status
                  : !complete(p) && next
                    ? '下一步 · ' + next.name
                    : status}
        </span>
        {live && live.tests > 0 && <strong>{live.tests} 次测试</strong>}
        <ChevronRight />
      </button>
      <em>
        {p.job
          ? Object.keys(done).length + ' 项已交付'
          : p.order.source === 'local'
            ? '本地规则'
            : 'Astra 提案'}
      </em>
    </div>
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
