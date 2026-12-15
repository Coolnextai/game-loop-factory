import { useState, useRef, useEffect } from 'react'
import { FleetDesk } from './pipeline/fleet/FleetDesk.tsx'
import { key as fleetKey } from './pipeline/fleet/record.ts'
import { Pipeline } from './pipeline/Studio.tsx'
import { useTide } from './pipeline/jobs.ts'
import { combine } from './pipeline/line.ts'
import type { Request as Commission } from './pipeline/plan.ts'
import { Desk, starter, autoExample } from './canvas/Desk.tsx'
import { useLine } from './canvas/jobs.ts'
import { complete, type NodeId } from './canvas/flow.ts'
import { ProjectGraph } from './canvas/ProjectGraph.tsx'
import { X, CloudOff } from 'lucide-react'
import { Voyage } from './runtime/Voyage.tsx'
import { chapterVersion, initialPlan, compileCampaign } from './core/campaign.ts'
import { useAutomatic } from './automatic.ts'
import { applyAuto } from './core/autopilot.ts'
import { produce, featuredVersions, briefFrom } from './core/production.ts'
import { type Boot, askAstra, Writer, loadExample } from './storage.ts'
import {
  type Space,
  type Direction,
  type Project,
  type Mark,
  lookup,
  active,
  uid,
  addRevision,
  say,
  adopt,
  idea,
  refName,
  runRecord,
} from './core/project.ts'
import {
  type Spec,
  type Kind,
  type Locked,
  verifyChange,
  makeSpec,
  labels,
  lockNames,
  key,
  sameField,
  environment,
} from './core/spec.ts'
import { type Task, localAnswer, proposal } from './core/producer.ts'
import { goals } from './core/evaluate.ts'
import { importProject, checkSpace } from './core/validate.ts'
import { type Runner } from './runtime/runner.ts'
import {
  Studio,
  type Focus,
  type Dialog,
  type Panel,
  type Tab,
  type Settings,
  type ContextData,
  type CompareRequest,
} from './studio.tsx'
import { Header, Navigation } from './components/Header.tsx'
import { Workbench } from './components/Workbench.tsx'
import { Sidebar } from './components/Producer.tsx'
import { Btn, Modal, message, IconBtn } from './components/ui.tsx'
import { Dialogs } from './components/Dialogs.tsx'
import { Lab } from './components/Lab.tsx'
import { HistoryPage } from './components/HistoryPage.tsx'
import { Compare } from './components/Compare.tsx'
import { BlindTest } from './components/BlindTest.tsx'

function departure(p: Project) {
  const plan = p.plan ?? initialPlan(p)
  return { campaign: compileCampaign(p, plan), ids: plan.stages.map(x => chapterVersion(p, x)) }
}
export function App({ initial }: { initial: Boot }) {
  const [w, put] = useState(initial.space),
    state = useRef(w)
  const query = new URLSearchParams(location.search)
  const [request, seedRequest] = useState<Partial<Commission>>()
  const [entry, reenter] = useState(0)
  const [deskId, setDeskId] = useState(() => {
    const link = query.get('showcase')
    if (link === fleetKey || (link && w.fleet?.projects.some(p => p.id === link))) return link
    if (link === 'voyage') return 'voyage'
    if (link === 'wind') return 'wind'
    if (link === 'spire' || (!link && ['lab', 'fun'].includes(query.get('view') || ''))) return 'spire'
    if (link === 'tide' || query.get('create') === 'tide')
      return link && w.pipeline?.projects.some(p => p.id === link) ? link : 'tide'
    if (link && w.pipeline?.projects.some(p => p.id === link)) return link
    if (link === autoExample.id) return link
    if (link && w.desk?.books.some(b => b.id === link)) return link
    if (link === 'bell' || query.get('play') === 'bell' || query.get('play') === 'box') return starter.id
    if (
      link ||
      initial.targeted ||
      query.has('view') ||
      query.has('role') ||
      query.has('play') ||
      query.has('project')
    )
      return ''
    if (w.pipeline?.selected) return w.pipeline.selected
    return w.desk?.selected ?? 'spire'
  })
  const [graph, showGraph] = useState(!deskId && query.get('view') === 'canvas')
  const [editNode, hint] = useState<NodeId>()
  const [tab, setView] = useState<Tab>(query.get('view') === 'rsi' ? 'lab' : 'studio'),
    [panel, setSide] = useState<Panel>(
      query.get('role') === 'designer' ? 'design' : query.get('role') === 'producer' ? 'producer' : 'flow',
    )
  const [focus, go] = useState<Focus>(query.get('view') === 'rsi' ? 'evolve' : 'summary'),
    [peer, setPeer] = useState('')
  const [modal, show] = useState<Dialog | undefined>()
  const [comparing, duo] = useState<CompareRequest | undefined>(() => {
      if (deskId || query.get('view') !== 'parallel') return
      const p = initial.space.list.find(x => x.id === initial.space.current)!
      const other = featuredVersions(p).filter(v => v.id !== p.active)
      if (!other.length) return
      const triple =
        query.get('screens') === '3' ||
        (query.get('screens') !== '2' && matchMedia('(min-width:960px)').matches && !p.controlled)
      return {
        a: p.active,
        b: triple ? other[0].id : (other.find(t => t.spec.mission === 'flight') || other[0]).id,
        third: triple ? other[1]?.id : undefined,
        style: 'dual',
      }
    }),
    [pair, setPair] = useState<[string, string]>()
  const [navOpen, menu] = useState(false)
  const [mark, setMark] = useState<Mark>(),
    [pinning, setPin] = useState(false)
  const [error, setError] = useState(''),
    [saveStatus, saveText] = useState(initial.mode === '内存' ? '未持久化' : '已保存')
  const [busy, enter] = useState(''),
    [draft, edit] = useState<Spec>(),
    [island, setIsland] = useState<number>()
  const [notice, notify] = useState(''),
    timer = useRef(0)
  const [settings, prefs] = useState<Settings>({
    token: '',
    model: 'local',
    budget: 1800,
    sound: false,
    touch: false,
  })
  const promptRef = useRef<HTMLTextAreaElement>(null),
    runner = useRef<Runner>(null),
    job = useRef<AbortController | null>(null)
  const [travel, travelSet] = useState(() => {
    const project = initial.space.list.find(x => x.id === initial.space.current)!
    if (
      new URLSearchParams(location.search).get('play') === 'journey' &&
      active(project).spec.kind === 'space'
    )
      return departure(project)
  })
  const [showChapters, chapters] = useState(false)
  const [writer] = useState(
    () =>
      new Writer((txt, issue) => {
        setError(issue || '')
        saveText(txt)
      }),
  )
  const pending = useRef<(() => void) | null>(null)
  const p = w.list.find(x => x.id === w.current)!,
    v = active(p),
    s = v.spec
  useEffect(() => {
    if (initial.fresh) writer.write(initial.space)
    const leave = (e: BeforeUnloadEvent) => {
      if (writer.running || writer.issue || job.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', leave)
    return () => window.removeEventListener('beforeunload', leave)
  }, [])
  useEffect(() => {
    if (!deskId) document.title = p.name + ' · Playfold'
  }, [p.name, deskId])
  function workspace(fn: (w: Space) => Space) {
    try {
      const next = fn(state.current)
      checkSpace(next)
      state.current = next
      put(next)
      writer.write(next)
    } catch (e) {
      toast(message(e))
      throw e
    }
  }
  function patch(fn: (p: Project) => Project) {
    workspace(data => ({ ...data, list: data.list.map(x => (x.id === p.id ? fn(x) : x)) }))
  }
  function toast(text: string) {
    notify(text)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => notify(''), 4100)
  }
  function clearScene(keepParallel = false) {
    hint(undefined)
    if (w.current !== state.current.current && location.search) {
      const url = new URL(location.href)
      for (const k of ['showcase', 'project', 'view', 'screens', 'role']) url.searchParams.delete(k)
      if (!deskId) url.searchParams.set('view', graph ? 'canvas' : 'studio')
      if (url.href !== location.href)
        try {
          history.replaceState(null, '', url)
        } catch {}
    }
    if (!keepParallel) duo(undefined)
    chapters(false)
    setMark(undefined)
    setPin(false)
    setIsland(undefined)
    edit(undefined)
    menu(false)
  }
  function guard(fn: () => void) {
    if (busy) {
      toast('正在生成，请等待或取消当前请求。')
      return
    }
    if (draft) {
      pending.current = fn
      show('discard')
      return
    }
    fn()
  }
  function diagram(on: boolean, node?: NodeId) {
    guard(() => {
      runner.current?.pause()
      clearScene()
      show(undefined)
      showGraph(on)
      hint(node)
      setView('studio')
      setSide(node === 'idea' ? 'producer' : node && node !== 'build' ? 'design' : 'flow')
      if (node === 'map' && s.kind === 'jump') setIsland(1)
      if (on || graph)
        try {
          const url = new URL(location.href)
          url.searchParams.set('view', on ? 'canvas' : 'studio')
          for (const k of ['role', 'screens', 'play', 'cue', 'lane', 'focus']) url.searchParams.delete(k)
          history.replaceState(null, '', url)
        } catch {}
      window.scrollTo({ top: 0 })
    })
  }
  const setPanel = (t: Panel) => {
    if (panel === t) return
    guard(() => {
      if (t === 'design') {
        setMark(undefined)
        setPin(false)
      }
      setIsland(undefined)
      hint(undefined)
      setSide(t)
    })
  }
  const select = (id: string, studio = false) => {
    if (!lookup(p, id)) return
    guard(() => {
      if (id !== p.active) {
        patch(p => ({ ...p, active: id }))
        clearScene()
      }
      if (studio) {
        setView('studio')
        setSide('producer')
      }
      show(undefined)
    })
  }
  const setTab = (t: Tab) => {
    if (comparing) duo(undefined)
    if (graph && t === 'studio' && tab === t && !comparing) {
      diagram(false)
      return
    }
    if (t === tab) return
    guard(() => {
      notify('')
      runner.current?.pause()
      clearScene()
      setView(t)
      window.scrollTo({ top: 0 })
    })
  }
  const open = (d?: Dialog) => {
    if (d) notify('')
    menu(false)
    if (d) runner.current?.pause()
    if (
      draft &&
      d &&
      ['new', 'reframe', 'export', 'publish', 'branch', 'art', 'info', 'versions', 'history'].includes(d)
    ) {
      guard(() => show(d))
      return
    }
    show(d)
  }
  function updateDeskUrl(id?: string, make = false, focus?: 'lab') {
    try {
      const url = new URL(location.href)
      for (const k of [
        'project',
        'play',
        'showcase',
        'view',
        'screens',
        'role',
        'create',
        'surface',
        'moment',
        'after',
        'focus',
        'cue',
        'lane',
        'round',
        'item',
        'review',
        'v1',
        'v2',
        'stage',
        'idea',
        'control',
        'pa',
        'pb',
        'fixed',
        'panel',
        'section',
        'from',
      ])
        url.searchParams.delete(k)
      if (id) url.searchParams.set('showcase', id === starter.id ? 'bell' : id)
      else url.searchParams.set('view', 'studio')
      if (make) url.searchParams.set('create', 'bell')
      if (focus) url.searchParams.set('view', focus)
      history.replaceState(null, '', url)
    } catch {}
  }
  function pipeline(id = 'tide', q?: Partial<Commission>, focus?: 'lab') {
    guard(() => {
      runner.current?.pause()
      clearScene()
      show(undefined)
      showGraph(false)
      seedRequest(q)
      reenter(x => x + 1)
      updateDeskUrl(id, false, focus)
      if (q)
        try {
          const url = new URL(location.href)
          url.searchParams.set('create', 'tide')
          history.replaceState(null, '', url)
        } catch {}
      setDeskId(id)
    })
  }
  function canvas(id = starter.id, make = false) {
    guard(() => {
      runner.current?.pause()
      clearScene()
      show(undefined)
      setView('studio')
      setSide('flow')
      showGraph(false)
      if (state.current.pipeline?.selected)
        workspace(s => ({ ...s, pipeline: { ...s.pipeline!, selected: '' } }))
      updateDeskUrl(id, make)
      setDeskId(id)
    })
  }
  function classic(id?: string, make = false) {
    guard(() => {
      clearScene()
      setView('studio')
      setSide('flow')
      if (
        (id && state.current.current !== id) ||
        state.current.desk?.selected !== '' ||
        state.current.pipeline?.selected
      ) {
        workspace(s => ({
          ...s,
          current: id || s.current,
          pipeline: s.pipeline ? { ...s.pipeline, selected: '' } : undefined,
          desk: { ...s.desk, selected: '', books: s.desk?.books || [] },
        }))
      }
      showGraph(false)
      updateDeskUrl()
      setDeskId('')
      show(make ? 'new' : undefined)
    })
  }
  const changeProject = (id: string) =>
    guard(() => {
      setPeer('')
      go('summary')
      workspace(w => ({ ...w, current: id, desk: w.desk ? { ...w.desk, selected: '' } : undefined }))
      clearScene()
      setView('studio')
      setSide('flow')
      show(undefined)
      window.scrollTo({ top: 0 })
    })
  const main = (id: string) =>
    guard(() => {
      if (!lookup(p, id)) return
      patch(current => adopt(current, id))
      clearScene(!!comparing)
      show(undefined)
      toast('主版本已更新为 ' + refName(lookup(p, id)!))
    })
  const lock = (f: Locked) => {
    if (draft && !sameField(s, draft, f)) {
      toast('请先保存或还原「' + lockNames[f] + '」的改动。')
      return
    }
    patch(current => ({
      ...current,
      locks: current.locks.includes(f) ? current.locks.filter(x => x !== f) : [...current.locks, f],
    }))
  }
  const branch: ContextData['branch'] = (idea, source, extra = {}) => {
    try {
      workspace(work => {
        const current = work.list.find(x => x.id === p.id)!
        const n = addRevision(current, v.id, idea, source, extra.request, extra.mark)
        const r = active(n)
        n.chat = [
          ...n.chat,
          say('producer', extra.reply || idea.note, { link: r.id, origin: source, tokens: extra.tokens }),
        ]
        return {
          ...work,
          list: work.list.map(x => (x.id === p.id ? n : x)),
          library: extra.art ? { ...work.library, ...extra.art } : work.library,
        }
      })
      clearScene()
      show(undefined)
      setView('studio')
      toast('分支已生成，主版本保持不变')
    } catch (e) {
      toast(message(e))
    }
  }
  const generate = async (task: Task, initial = false) => {
    const controller = new AbortController()
    job.current = controller
    enter(settings.model === 'local' ? '正在检查规则' : 'Astra 正在设计')
    try {
      if (settings.model === 'astra')
        return await askAstra(uid(), task, settings.token, settings.budget, controller.signal)
      await new Promise<void>(r => requestAnimationFrame(() => r()))
      if (controller.signal.aborted) throw new DOMException('已取消', 'AbortError')
      return localAnswer(task, initial)
    } finally {
      enter('')
      job.current = null
    }
  }
  const ask = async (q: string) => {
    if (job.current || !q.trim() || draft) return
    runner.current?.pause()
    const type = settings.model === 'astra' ? 'Astra' : '制作人'
    const request = q.trim().slice(0, 1400)
    patch(x => ({ ...x, chat: [...x.chat, say('you', request, { mark })] }))
    const task = {
      ...proposal(request, s.kind, s, p.locks, mark, p.lab[v.id]),
      brief: p.brief,
      intent: p.intent + (p.priority ? ' 优先验证「' + goals[p.priority] + '」。' : ''),
      audience: p.audience,
    }
    try {
      const reply = await generate(task)
      if (reply.idea) {
        verifyChange(s, reply.idea.spec, p.locks)
        branch(reply.idea, type, { reply: reply.reply, request, mark, tokens: reply.tokens })
      } else {
        patch(x => ({
          ...x,
          chat: [...x.chat, say('producer', reply.reply, { origin: type, tokens: reply.tokens })],
        }))
        setMark(undefined)
      }
    } catch (e) {
      const cancelled = e instanceof Error && e.name === 'AbortError'
      patch(x => ({
        ...x,
        chat: [
          ...x.chat,
          say('producer', (cancelled ? '已取消生成。' : message(e)) + ' 当前版本未改变。', { kind: 'issue' }),
        ],
      }))
    }
  }
  const create = async (k: Kind, n: string, q: string, guide: Direction, automatic = false) => {
    if (job.current) return
    const query = q.trim() || '创建一个' + labels[k] + '游戏'
    const task = {
      ...proposal(query, k),
      audience: guide.audience || briefFrom(makeSpec(k), query).audience,
      intent:
        (guide.intent || briefFrom(makeSpec(k), query).intent) +
        ' 优先验证「' +
        goals[guide.priority] +
        '」。',
    }
    const ans = await generate(task, true)
    if (!ans.idea && settings.model === 'astra') throw new Error(ans.reply)
    const result = ans.idea || idea(makeSpec(k), environment(makeSpec(k)), ans.reply)
    const controller = new AbortController()
    job.current = controller
    let fresh: Project
    try {
      const inferred = briefFrom(result.spec, query)
      fresh = await produce(
        {
          name: n.trim(),
          brief: query,
          idea: result,
          automatic,
          source: settings.model,
          guide: {
            ...guide,
            audience: guide.audience || inferred.audience,
            intent: guide.intent || inferred.intent,
          },
        },
        async text => {
          enter(text)
          await new Promise<void>(done => window.setTimeout(done, 0))
          controller.signal.throwIfAborted()
        },
      )
    } finally {
      job.current = null
      enter('')
    }
    workspace(w => ({ ...w, current: fresh.id, list: [fresh, ...w.list] }))
    clearScene()
    setPeer('')
    go('summary')
    setView('studio')
    setSide('flow')
    show(undefined)
    toast(
      fresh.auto?.enabled
        ? '平行筛选完成，已开始全自动 RSI'
        : automatic
          ? fresh.production!.reason
          : '3 个版本已生成，平行测试已完成',
    )
  }
  const importFile = async (file: File) => {
    try {
      if (file.size > 48 * 1024 * 1024) throw new Error('请选择小于 48 MB 的项目文件。')
      const json = JSON.parse(await file.text())
      const next = importProject(json, state.current)
      if (deskId) {
        setDeskId('')
        updateDeskUrl()
        if (next.desk) next.desk = { ...next.desk, selected: '' }
      }
      guard(() => {
        workspace(() => next)
        clearScene()
        setPeer('')
        go('summary')
        show(undefined)
        setView('studio')
        setSide('producer')
        toast('已导入项目副本')
      })
    } catch (e) {
      toast('导入未完成。' + message(e))
    }
  }
  const pin = (yes: boolean) => {
    if (yes) {
      runner.current?.pause()
      setMark(undefined)
    }
    setPin(yes)
  }
  const compare = (opts?: CompareRequest) => {
    if (!opts) {
      duo(undefined)
      return
    }
    guard(() => {
      runner.current?.pause()
      menu(false)
      show(undefined)
      duo(opts)
    })
  }
  const liveJobs = useAutomatic(
    w,
    initial.mode === 'SQLite',
    !!error || saveStatus === '保存中',
    delivery => {
      const latest = state.current
      const item = latest.list.find(x => x.id === delivery.pid)
      if (!item) return
      const here = item.id === latest.current
      const safe =
        !here ||
        (!draft &&
          !pinning &&
          !mark &&
          !busy &&
          !travel &&
          !comparing &&
          !pair &&
          (!modal || modal === 'auto') &&
          (!document.querySelector('[role="dialog"]') || modal === 'auto') &&
          (!runner.current || runner.current.phase === 'ready'))
      const result = applyAuto(item, delivery, safe)
      if (result === item) return
      const next = { ...latest, list: latest.list.map(x => (x === item ? result : x)) }
      checkSpace(next)
      if (initial.mode === 'SQLite') {
        state.current = next
        put(next)
      } else workspace(() => next)
      if (here) {
        if (item.active !== result.active) {
          setIsland(undefined)
          setPeer(item.active)
        }
        toast(delivery.result.message + (!safe && item.head !== result.head ? ' 已保留当前预览。' : ''))
      }
    },
  )
  const runs = useLine(
    w,
    initial.mode === 'SQLite',
    !!error || saveStatus === '保存中',
    (id, token, outcome) => {
      const s = state.current
      if (!s.desk?.books.find(b => b.id === id && b.job?.token === token)) return
      const next = {
        ...s,
        desk: { ...s.desk, books: s.desk.books.map(b => (b.id === id ? complete(b, outcome) : b)) },
      }
      checkSpace(next)
      if (initial.mode === 'SQLite') {
        state.current = next
        put(next)
      } else workspace(() => next)
    },
  )
  const tide = useTide(
    w,
    initial.mode === 'SQLite',
    !!error || saveStatus === '保存中',
    (id, token, answer, clientWrite) => {
      const s = state.current
      if (!s.pipeline?.projects.some(x => x.id === id && x.job?.token === token)) return
      const next = {
        ...s,
        pipeline: {
          ...s.pipeline,
          projects: s.pipeline.projects.map(x => (x.id === id ? combine(x, answer) : x)),
        },
      }
      checkSpace(next)
      // A media handoff resumes with a client-generated token that SQLite has not seen.
      if (initial.mode === 'SQLite' && !clientWrite) {
        state.current = next
        put(next)
      } else workspace(() => next)
    },
  )
  const ui: ContextData = {
    pipeline,
    canvas,
    diagram,
    editNode,
    flush: async () => {
      while (writer.running) await new Promise(ok => window.setTimeout(ok, 16))
      if (writer.issue) throw new Error(writer.issue)
    },
    parallel: !!comparing,
    showcase: () =>
      guard(() => {
        if (w.list.length >= 200 && !w.list.some(x => x.production?.sample)) return toast('项目数已达到上限')
        workspace(loadExample)
        clearScene()
        setSide('flow')
        setView('studio')
        setPeer('')
        go('summary')
        show(undefined)
      }),
    openParallel: () => {
      if (comparing) return
      const others = featuredVersions(p).filter(r => r.id !== v.id)
      if (!others.length) return toast('请先创建新的分支')
      if (others.length > 1 && !p.controlled && matchMedia('(min-width:960px)').matches)
        return compare({ a: v.id, b: others[0].id, third: others[1].id, style: 'dual' })
      const partner =
        others.find(r => r.spec.mission === 'flight') ||
        others.find(r => r.spec.mission !== v.spec.mission) ||
        others[others.length - 1]
      compare({ a: v.id, b: partner.id, style: 'dual' })
    },
    startVoyage: (fromDesign = false, preview, back) =>
      guard(() => {
        runner.current?.pause()
        notify('')
        menu(false)
        chapters(fromDesign)
        if (back) duo(back)
        travelSet(departure(preview ? { ...p, plan: preview } : p))
      }),
    showChapters,
    job: liveJobs[p.id],
    focus,
    go,
    peer,
    setPeer,
    w,
    p,
    v,
    s,
    runner,
    boot: initial,
    tab,
    panel,
    settings,
    modal,
    busy,
    mark,
    pinning,
    error,
    saveStatus,
    navOpen,
    setTab,
    setPanel,
    open,
    toast,
    track: x => patch(p => ({ ...p, events: [x, ...p.events] })),
    patch,
    workspace,
    select,
    main,
    changeProject,
    branch,
    ask,
    design: task => generate({ ...task, role: 'designer' }),
    cancel: () => job.current?.abort(),
    configure: change => prefs(x => ({ ...x, ...change })),
    compare,
    blind: (a, b) => {
      runner.current?.pause()
      notify('')
      setPair([a, b])
    },
    tag: setMark,
    pin,
    showMap: i => {
      runner.current?.pause()
      setMark(undefined)
      setPin(false)
      setIsland(i)
      setSide('design')
      setView('studio')
    },
    island,
    draft,
    setDraft: edit,
    lock,
    create,
    importFile,
    retry: () => writer.write(state.current),
    promptRef,
    menu,
  }
  return (
    <Studio.Provider value={ui}>
      {deskId === fleetKey || w.fleet?.projects.some(p => p.id === deskId) ? (
        <FleetDesk id={deskId} key={deskId + '-' + entry} />
      ) : deskId === 'tide' ||
      deskId === 'spire' ||
      deskId === 'wind' ||
      deskId === 'voyage' ||
      w.pipeline?.projects.some(x => x.id === deskId) ? (
        <Pipeline id={deskId} key={deskId + '-' + entry} progress={tide} initialRequest={request} />
      ) : deskId ? (
        <Desk id={deskId} key={deskId} choose={canvas} classic={classic} live={runs[deskId]} />
      ) : travel ? (
        <Voyage
          name={p.name}
          campaign={travel.campaign}
          returnLabel={comparing ? '返回平行试玩' : '返回创作台'}
          images={w.library}
          observe={(index, g, trace, assisted) => {
            const rev = lookup(p, travel.ids[index])
            // Do not attribute altered chapter seeds or a loadout to the underlying revision.
            if (rev && key(rev.spec) === key(g.spec)) {
              const run = runRecord(rev.id, g, trace, assisted)
              try {
                patch(x => ({ ...x, runs: [run, ...x.runs].slice(0, 60) }))
              } catch {
                /* A save error never interrupts play. */
              }
            }
          }}
          close={() => {
            if (location.protocol.startsWith('http')) {
              const url = new URL(location.href)
              url.searchParams.delete('play')
              history.replaceState(null, '', url)
            }
            travelSet(undefined)
          }}
        />
      ) : pair ? (
        <BlindTest ids={pair} close={() => setPair(undefined)} />
      ) : (
        <>
          <div className={'app-shell' + (comparing ? ' comparing' : '')}>
            <Header />
            {tab === 'studio' && graph ? (
              <ProjectGraph key={p.id} />
            ) : tab === 'studio' ? (
              <div className="studio" key={p.id}>
                <Sidebar />
                <Workbench />
              </div>
            ) : tab === 'lab' ? (
              <Lab key={p.id} />
            ) : (
              <HistoryPage key={p.id} />
            )}
            {comparing && (
              <Compare
                options={comparing}
                key={p.id + '-' + comparing.a + '-' + comparing.b}
                close={() => duo(undefined)}
              />
            )}
            <Navigation mobile />
          </div>
          {modal === 'discard' ? (
            <Modal
              title="保留设计稿的改动？"
              dismiss={() => show(undefined)}
              footer={
                <>
                  <Btn
                    onClick={() => {
                      show(undefined)
                      pending.current = null
                    }}
                  >
                    继续编辑
                  </Btn>
                  <Btn
                    kind="danger"
                    onClick={() => {
                      edit(undefined)
                      show(undefined)
                      pending.current?.()
                      pending.current = null
                    }}
                  >
                    放弃改动
                  </Btn>
                </>
              }
            >
              有尚未保存的规则改动。可回到设计稿将它保存为新分支。
            </Modal>
          ) : (
            modal && <Dialogs key={modal} dialog={modal} />
          )}
          {error && modal !== 'storage' && (
            <button className="save-error" onClick={() => open('storage')}>
              <CloudOff size={16} />
              保存异常 · 点此查看
            </button>
          )}
        </>
      )}
      {notice && !pair && !travel && (
        <div role="status" className="toast">
          <span>{notice}</span>
          <IconBtn label="关闭提示" onClick={() => notify('')}>
            <X />
          </IconBtn>
        </div>
      )}
    </Studio.Provider>
  )
}
