import { useState, useEffect, useRef } from 'react'
import {
  CloudCheck,
  CloudOff,
  ChevronDown,
  ArrowUpRight,
  Workflow,
  Columns2,
  Repeat2,
  History,
  Check,
  ChevronRight,
  Plus,
  Download,
  Settings2,
  FolderInput,
  ChevronUp,
  Pause,
  Play,
  Clapperboard,
  MonitorPlay,
  BookOpen,
  PenLine,
  LoaderCircle,
  HelpCircle,
  Ellipsis,
  Boxes,
  Activity,
  CheckCircle2,
  LockKeyhole,
  Undo2,
  AudioLines,
  MoveRight,
  Route,
  Timer,
  SlidersHorizontal,
} from 'lucide-react'
import { useStudio } from '../studio.tsx'
import { Logo, IconBtn, Btn, outside, message } from '../components/ui.tsx'
import { Picture } from '../runtime/Stage.tsx'
import { active } from '../core/project.ts'
import { Player, Still } from '../bell/Player.tsx'
import { choices, signature } from '../bell/rules.ts'
import { asset, sky, portrait } from '../bell/art.ts'
import { aims } from '../bell/review.ts'
import {
  nodeIcon,
  modeIcon,
  LineContext,
  useLine,
  type Program,
  type Pop,
  type DeskContext,
} from './context.tsx'
import {
  checkpoints,
  modes,
  modeDetails,
  setMode,
  fields,
  nodeTitle,
  team,
  nodeOrder,
  sign,
  begin,
  halt,
  resume,
  addSession,
  nextNode,
  directorGate,
  statusOf,
  resolved,
  ver,
  validReview,
  isDraft,
  appliedLabel,
  type Live,
  type Mode,
  type Book,
  type NodeId,
  type Page,
} from './flow.ts'
import { importBook } from './check.ts'
import { Making } from './Making.tsx'
import { Lab } from './Lab.tsx'
import { Inspector } from './Inspector.tsx'
import { Popups } from './Popups.tsx'
import { Parallel, ReviewPage, Archive } from './Review.tsx'
import example from './example.json' with { type: 'json' }
import evolution from './evolution.json' with { type: 'json' }
import './desk.css'
import './lab.css'

export const starter = example as unknown as Book
export const autoExample = evolution as unknown as Book
type Data = {
  id: string
  choose: (id: string, make?: boolean) => void
  classic: (id?: string, make?: boolean) => void
  live?: Live
}
function firstPage(): Page {
  const value = new URLSearchParams(location.search).get('view')
  return value === 'process' ||
    value === 'rsi' ||
    value === 'parallel' ||
    value === 'history' ||
    value === 'decision'
    ? value
    : 'canvas'
}
function listWith(list: Book[], b: Book) {
  return list.some(p => p.id === b.id) ? list.map(p => (p.id === b.id ? b : p)) : [b, ...list]
}
export function Desk({ id, choose, classic, live }: Data) {
  const ui = useStudio()
  const { w, workspace, toast } = ui
  const b = w.desk?.books.find(p => p.id === id) ?? (id === autoExample.id ? autoExample : starter)
  const [page, setPage] = useState<Page>(firstPage)
  const [zoom, setZoom] = useState(() => new URLSearchParams(location.search).get('focus') === 'loop')
  const [trialNote, status] = useState('')
  const change = (on: boolean) => {
    select(undefined)
    setZoom(on)
    try {
      const link = new URL(location.href)
      if (on) link.searchParams.set('focus', 'loop')
      else link.searchParams.delete('focus')
      history.replaceState(null, '', link)
    } catch {}
  }
  const [showing, pickCheckpoint] = useState<{ offset?: number; serial: number }>({ serial: 0 })
  function watch(index?: number) {
    if (!checkpoints(b).length) {
      dialog('process')
      return
    }
    pickCheckpoint(old => ({ offset: index, serial: old.serial + 1 }))
    goto('process')
  }
  const [selected, select] = useState<NodeId | undefined>()
  const [pop, dialog] = useState<Pop | undefined>(
    new URLSearchParams(location.search).get('create') === 'bell' ? 'create' : undefined,
  )
  const [program, preview] = useState<(Program & { spec: Book['draft'] }) | undefined>(() => {
    const button = new URLSearchParams(location.search).get('play')
    if (button === 'bell' || button === 'box') return { spec: b.draft, box: button === 'box' }
  })
  const [cycle, setCycle] = useState(0)
  const [input, setInputSource] = useState<string>()
  const review = b.reviews.find(r => r.cycle === cycle) || b.reviews[0]
  const old = useRef(!!b.job)
  useEffect(() => {
    document.title = b.title + ' · Playfold'
  }, [b.title])
  useEffect(() => {
    if (!b.job && old.current) {
      setCycle(0)
      if (b.error) toast(b.error)
      else if (b.paused) toast('已暂停，已保存的构建不受影响。')
      else if (directorGate(b)) {
        select(directorGate(b))
        setPage('canvas')
      } else if (b.mode === 'pro') toast(b.events[0]?.caption || '构建完成')
      else
        toast(
          b.head
            ? ver(b.head) + ' 已就绪。' + (b.mode === 'auto' ? '本轮自动制作已结束。' : '可以查看平行试玩。')
            : '本轮检查已完成。',
        )
    }
    old.current = !!b.job
  }, [b.job?.token])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        program ||
        pop ||
        ui.modal ||
        document.querySelector('[aria-modal="true"]') ||
        document.querySelector('.be-pair,.be-player[data-study]')
      )
        return
      if (page === 'process') {
        if (e.key === 'Escape') goto('canvas')
        return
      }
      if ((e.target as Element)?.closest('textarea,input,select,[contenteditable]')) return
      if (e.key === 'Escape') select(undefined)
      if ((e.metaKey || e.ctrlKey) && e.code === 'Enter') {
        e.preventDefault()
        if (page === 'canvas' && trialNote) {
          toast('请先退出预览，或在自动进化节点对测这次修改。')
          return
        }
        step()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function edit(fn: (b: Book) => Book) {
    try {
      workspace(s => {
        const books = s.desk?.books || [],
          old = books.find(p => p.id === b.id) || b
        const next = fn(old)
        return { ...s, desk: { books: listWith(books, next), selected: b.id } }
      })
    } catch (e) {
      toast(message(e))
    }
  }
  function syncQuery(page: Page, showBook = true) {
    try {
      const url = new URL(location.href)
      for (const k of [
        'project',
        'screens',
        'role',
        'play',
        'create',
        'view',
        ...(page === 'canvas' ? [] : ['focus', 'cue', 'lane', 'round']),
      ])
        url.searchParams.delete(k)
      if (page !== 'decision') {
        url.searchParams.delete('moment')
        url.searchParams.delete('after')
      }
      if (showBook) url.searchParams.set('showcase', b.id === starter.id ? 'bell' : b.id)
      if (page !== 'canvas') url.searchParams.set('view', page)
      else if (zoom) url.searchParams.set('focus', 'loop')
      history.replaceState(null, '', url)
    } catch {}
  }
  function goto(p: Page) {
    setInputSource(undefined)
    setPage(p)
    dialog(undefined)
    select(undefined)
    if (p !== page) syncQuery(p)
  }
  function inspect(k?: NodeId) {
    if (page !== 'canvas' && k) goto('canvas')
    select(k)
  }
  const run: DeskContext['run'] = (kind = 'produce', lever = 'mechanic', node) => {
    if (b.job) return
    setCycle(0)
    edit(p => begin(p, kind, lever, node))
  }
  function step() {
    if (b.job) {
      edit(halt)
      return
    }
    if (b.paused) {
      edit(resume)
      return
    }
    const gate = directorGate(b)
    if (gate) {
      if (selected === gate) {
        select(undefined)
        edit(f => begin(sign(f, gate)))
      } else inspect(gate)
      return
    }
    if (b.mode === 'pro') {
      const target = selected || nextNode(b)
      run('single', target === 'test' ? 'adaptive' : 'mechanic', target)
      return
    }
    if (nodeOrder.every(k => resolved(b, k)) && !isDraft(b)) {
      run('review', 'adaptive')
      return
    }
    run()
  }
  function insert(next: Book) {
    if (w.desk && w.desk.books.length >= 48) {
      toast('连线项目已达上限。请先导出文件。')
      return
    }
    workspace(s => ({ ...s, desk: { selected: next.id, books: [next, ...(s.desk?.books || [])] } }))
    choose(next.id)
  }
  function play(options: Program = {}) {
    if (b.job) {
      toast('制作进行中。请在合成完成后试玩，或先暂停。')
      return
    }
    const spec = options.spec || b.draft
    preview({
      ...options,
      spec,
      seed:
        options.seed ??
        (signature(spec) === signature(b.draft)
          ? b.versions.find(v => v.num === b.head)?.proof?.seed
          : undefined),
    })
  }
  function hide() {
    preview(undefined)
    syncQuery(page)
  }
  function see(r: NonNullable<DeskContext['review']>, info = false) {
    setCycle(r.cycle)
    goto(info ? 'rsi' : 'parallel')
  }
  function trace(r: NonNullable<DeskContext['review']>, driver: string) {
    if (driver.startsWith('fork-')) {
      setCycle(r.cycle)
      goto('decision')
    } else see(r)
    setInputSource(driver)
  }
  const ctx: DeskContext = {
    input,
    trace,
    b,
    live: b.job?.token === live?.token ? live : undefined,
    edit,
    page,
    goto,
    selected,
    scope: { zoom, change, preview: trialNote, status },
    inspect,
    dialog,
    play,
    run,
    step,
    watch,
    openBook: choose,
    insert,
    classic,
    review,
    see,
  }
  return (
    <LineContext.Provider value={ctx}>
      <div className="fl-studio">
        <div className="fl-shell" inert={!!program || !!pop || ui.modal !== undefined}>
          <Top />
          <main className="fl-main">
            {page === 'canvas' ? (
              <Graph frozen={!!program || !!pop || !!ui.modal} />
            ) : page === 'process' ? (
              <Making
                key={showing.serial}
                at={showing.offset}
                frozen={!!program || !!pop || !!ui.modal}
                render={id => <Stage id={id} historical />}
              />
            ) : page === 'rsi' ? (
              <ReviewPage />
            ) : page === 'history' ? (
              <Archive />
            ) : (
              <Parallel />
            )}
            {selected && page === 'canvas' && <Inspector id={selected} key={selected} />}
          </main>
          <Nav mobile />
        </div>
        {pop && !program && <Popups key={pop} which={pop} />}
        {program && (
          <Player
            {...program}
            title={b.title}
            onBack={hide}
            onReview={() => {
              hide()
              setCycle(0)
              goto('rsi')
            }}
            onTake={page === 'process' ? undefined : t => edit(x => addSession(x, t))}
          />
        )}
      </div>
    </LineContext.Provider>
  )
}
function Nav({ mobile = false }: { mobile?: boolean }) {
  const { page, goto, b } = useLine()
  const { pipeline } = useStudio()
  const links = [
    ['canvas', '创作台', Workflow],
    ['parallel', '平行试玩', Columns2],
    ['rsi', 'RSI 进化', Repeat2],
    ['history', '版本', History],
  ] as const
  return (
    <nav className={'fl-nav' + (mobile ? ' fl-footnav' : '')} aria-label={mobile ? '移动端主导航' : '主导航'}>
      <button className="fl-pipeline" onClick={() => pipeline()}>
        <Workflow />
        制作管线
      </button>
      {links.map(([key, name, I]) => (
        <button
          onClick={() => goto(key)}
          key={key}
          aria-current={
            page === key ||
            (page === 'process' && key === 'canvas') ||
            (page === 'decision' && key === 'parallel')
              ? 'page'
              : undefined
          }
        >
          <I />
          {name}
          {key === 'rsi' && b.job && <i />}
        </button>
      ))}
    </nav>
  )
}
function Top() {
  const { w, saveStatus, error, boot, importFile, toast, pipeline } = useStudio()
  const { b, dialog, classic, openBook, insert, page } = useLine()
  const [pop, show] = useState<'books' | 'mode' | 'more'>()
  const host = outside<HTMLDivElement>(!!pop, () => show(undefined)),
    input = useRef<HTMLInputElement>(null)
  const ModeIcon = modeIcon[b.mode]
  useEffect(() => show(undefined), [page, b.id])
  function hide() {
    show(undefined)
  }
  function toggle(n: typeof pop) {
    show(n === pop ? undefined : n)
  }
  async function read(f: File) {
    try {
      if (f.size > 48 * 1024 * 1024) throw new Error('文件大于 48 MB')
      const d = JSON.parse(await f.text())
      if (d?.format === 'playfold-bell-4') insert(importBook(d))
      else {
        await importFile(f)
      }
    } catch (e) {
      toast('导入未完成。' + message(e))
    }
  }
  return (
    <header
      className="fl-top"
      ref={host}
      onClick={e => {
        if ((e.target as Element).closest('.fl-nav')) hide()
      }}
    >
      <div className="fl-brand">
        <Logo />
        <i />
        <button
          className="fl-name"
          aria-label={'项目 · ' + b.title}
          onClick={() => toggle('books')}
          aria-expanded={pop === 'books'}
        >
          <b>{b.title}</b>
          <ChevronDown />
        </button>
        <IconBtn
          label="新建游戏"
          className="fl-add"
          onClick={() => {
            hide()
            dialog('create')
          }}
        >
          <Plus />
        </IconBtn>
        <button
          className={'fl-saved' + (error ? ' issue' : '')}
          onClick={() => {
            hide()
            dialog('storage')
          }}
          title={error || boot.mode + ' · ' + saveStatus}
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
        {pop === 'books' && (
          <div className="fl-popup fl-books">
            <label>连线项目</label>
            <div className="fl-booklist">
              {booksWithSamples(w.desk?.books).map(p => (
                <button
                  key={p.id}
                  onClick={() => {
                    hide()
                    if (b.id !== p.id) openBook(p.id)
                  }}
                >
                  <img alt="" src={asset(portrait(p.draft.actor))} />
                  <span>
                    <b>{p.title}</b>
                    <small>
                      {p.id === autoExample.id
                        ? '自动进化 · ' + p.reviews.length + ' 轮复验'
                        : '二次元动作冒险 · ' + p.versions.length + ' 个版本'}
                    </small>
                  </span>
                  {b.id === p.id && <Check />}
                </button>
              ))}
              <label>多玩法制作</label>
              <button onClick={() => pipeline()}>
                <img alt="" src={asset('belldusk')} />
                <span>
                  <b>渡铃 · 归潮</b>
                  <small>四套玩法 · 多系统进化</small>
                </span>
                <ChevronRight />
              </button>
              {w.pipeline?.projects.map(x => (
                <button key={x.id} onClick={() => pipeline(x.id)}>
                  <img alt="" src={asset(portrait(x.d.hero))} />
                  <span>
                    <b>{x.q.title}</b>
                    <small>制作管线 · {x.versions.length} 个版本</small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
              <label>已有项目</label>
              {w.list.map(p => (
                <button
                  key={p.id}
                  onClick={() => {
                    hide()
                    classic(p.id)
                  }}
                >
                  <Picture s={active(p).spec} images={w.library} width={130} />
                  <span>
                    <b>{p.name}</b>
                    <small>原工作台 · {p.versions.length} 个版本</small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                hide()
                dialog('create')
              }}
            >
              <Plus />
              新建游戏
            </button>
            <button
              onClick={() => {
                hide()
                input.current?.click()
              }}
            >
              <FolderInput />
              导入项目
            </button>
          </div>
        )}
        <input
          type="file"
          hidden
          ref={input}
          accept=".json,.playfold"
          onChange={e => {
            const f = e.currentTarget.files?.[0]
            if (f) void read(f)
            e.currentTarget.value = ''
          }}
        />
      </div>
      <Nav />
      <div className="fl-head-actions">
        <div className="fl-modewrap">
          <button className="fl-mode" onClick={() => toggle('mode')} aria-expanded={pop === 'mode'}>
            <ModeIcon />
            {modes[b.mode]}
            <ChevronDown />
          </button>
          {pop === 'mode' && (
            <div className="fl-popup fl-modes">
              <ModePicker dismiss={hide} />
            </div>
          )}
        </div>
        <IconBtn
          label="制作设置"
          className="fl-config"
          onClick={() => {
            hide()
            dialog('settings')
          }}
        >
          <Settings2 />
        </IconBtn>
        <Btn
          kind="normal"
          icon={<Download />}
          className="fl-export"
          onClick={() => {
            hide()
            dialog('export')
          }}
        >
          导出
        </Btn>
        <IconBtn label="更多操作" className="fl-more" onClick={() => toggle('more')}>
          <Ellipsis />
        </IconBtn>
        {pop === 'more' && (
          <div className="fl-popup fl-moremenu">
            <button
              onClick={() => {
                hide()
                dialog('create')
              }}
            >
              <Plus />
              新建游戏
            </button>
            <button
              onClick={() => {
                hide()
                dialog('settings')
              }}
            >
              <Settings2 />
              制作设置
            </button>
            <button
              onClick={() => {
                hide()
                dialog('storage')
              }}
            >
              <CloudCheck />
              {saveStatus}
            </button>
            <button
              onClick={() => {
                hide()
                dialog('export')
              }}
            >
              <Download />
              导出
            </button>
          </div>
        )}
      </div>
    </header>
  )
}
function booksWithSamples(list: Book[] = []) {
  return [...list, ...[starter, autoExample].filter(s => !list.some(x => x.id === s.id))]
}
export function ModePicker({ dismiss }: { dismiss: () => void }) {
  const { b, edit, inspect, dialog } = useLine()
  return (
    <>
      <label>创作模式</label>
      {(Object.keys(modes) as Mode[]).map(k => {
        const I = modeIcon[k]
        return (
          <button
            key={k}
            aria-pressed={b.mode === k}
            onClick={() => {
              if (b.mode !== k) {
                edit(p => setMode(p, k))
                inspect(undefined)
              }
              dismiss()
            }}
          >
            <I />
            <span>
              <b>{modes[k]}</b>
              <small>{modeDetails[k]}</small>
            </span>
            {b.mode === k && <Check />}
          </button>
        )
      })}
      {b.job && <p>切换会中止未完成的批次，保留已保存的版本。</p>}
      <button
        onClick={() => {
          dismiss()
          dialog('modes')
        }}
      >
        <BookOpen />
        对比模式与职责
      </button>
    </>
  )
}

function statusText(b: Book, selected?: NodeId) {
  if (b.job) return '暂停制作'
  if (b.paused) return '继续制作'
  const gate = directorGate(b)
  if (gate) return (selected === gate ? '通过' : '审核') + nodeTitle[gate]
  if (b.mode === 'pro') return '构建' + nodeTitle[selected || nextNode(b)]
  if (b.mode === 'auto') return isDraft(b) || !resolved(b, 'test') ? '全自动制作' : '自动优化'
  if (nodeOrder.every(k => resolved(b, k)) && !isDraft(b)) return '发起复验'
  return b.head ? '更新制作' : '开始制作'
}
export function RunButton({ kind = 'normal' }: { kind?: 'normal' | 'primary' | 'tint' }) {
  const { b, step, selected } = useLine()
  const label = statusText(b, selected)
  const I = b.job
    ? Pause
    : b.paused
      ? Play
      : label === '发起复验'
        ? Repeat2
        : b.mode === 'pro'
          ? Boxes
          : b.mode === 'auto'
            ? Repeat2
            : directorGate(b)
              ? CheckCircle2
              : Play
  return (
    <Btn className="fl-run" kind={kind} icon={<I />} onClick={step}>
      {label}
    </Btn>
  )
}
function Graph({ frozen }: { frozen: boolean }) {
  const { b, live, inspect, dialog, watch } = useLine()
  const count = nodeOrder.filter(k => resolved(b, k)).length
  const wait = directorGate(b)
  return (
    <Lab
      frozen={frozen}
      draw={(id, trial) => <Stage id={id} trial={trial} />}
      visual={s => <CoreVisual actor={s.actor} />}
      controls={(toggle, override) => (
        <>
          <div className="fl-stage-label">
            <span>
              <Workflow />
              创作画布
            </span>
            <i />
            <button onClick={() => dialog('process')} aria-label="查看制作流程">
              <span>
                {b.job
                  ? live?.step || '准备制作'
                  : b.error
                    ? '合成待检查'
                    : b.paused
                      ? '已暂停'
                      : wait
                        ? '待审核 · ' + nodeTitle[wait]
                        : count === 7
                          ? '已合成'
                          : count + ' / 7 已完成'}
              </span>
              <ChevronRight />
            </button>
          </div>
          {toggle}
          <div className="fl-hud-controls">
            <IconBtn label="画布与角色说明" onClick={() => dialog('instructions')}>
              <HelpCircle />
            </IconBtn>
            <Btn icon={<Clapperboard />} kind="ghost" className="fl-process" onClick={() => watch()}>
              {b.events.length ? '制作回放' : '制作记录'}
            </Btn>
            {override ?? <RunButton kind={isDraft(b) || b.job || wait ? 'primary' : 'normal'} />}
          </div>
        </>
      )}
      foot={
        <>
          <button className="fl-model" onClick={() => dialog('settings')}>
            <Activity />
            {appliedLabel(b)}
            <ChevronUp />
          </button>
          <button
            className="fl-status"
            onClick={() => (b.error || wait ? inspect(wait || 'map') : dialog('process'))}
          >
            {b.error || b.job
              ? b.error || live?.step || '准备中'
              : b.paused
                ? '已暂停，已保留上次构建'
                : wait
                  ? '等待你审核' + nodeTitle[wait]
                  : b.mode === 'pro'
                    ? '专业模式 · 选择节点编辑参数'
                    : b.mode === 'auto'
                      ? '全自动 · 最多 ' + b.rounds + ' 轮复验'
                      : '导演模式 · 由你确认关键设计'}
          </button>
        </>
      }
    />
  )
}
function CoreVisual({ actor }: { actor: Book['draft']['actor'] }) {
  const art = actor === 'courier' ? 'bellposes' : 'bellwposes'
  return (
    <div className="fl-diagram">
      <svg viewBox="0 0 240 128" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 105H240 M0 108H240" stroke="#d2cce9" strokeWidth=".75" />
        <path d="M40 71Q123 6 194 52" fill="none" stroke="#8f7ccf" strokeWidth="1.3" strokeDasharray="4 4" />
        <path d="M187 44 195 52 184 53" fill="none" stroke="#8f7ccf" strokeWidth="1.6" />
        <path d="M41 73 197 64" stroke="#a383ed" strokeWidth="5" opacity=".24" />
        <path d="M41 73 197 64" stroke="#6652cc" strokeWidth="1.7" />
        {[95, 139].map((x, i) => (
          <g key={i} transform={'translate(' + x + ' ' + (70 - 3 * i) + ')'}>
            <circle r="12.5" stroke="#9581df" fill="#fbfaff" />
            <path d="M0 -8 6 0 0 8 -6 0Z" fill="#8060d8" />
          </g>
        ))}
        <ellipse cx="43" cy="105" rx="22" ry="3" fill="#574977" opacity=".14" />
        <ellipse cx="196" cy="105" rx="25" ry="3" fill="#574977" opacity=".19" />
      </svg>
      <i className="fl-pose ghost" style={{ backgroundImage: 'url("' + asset(art) + '")' }} />
      <i className="fl-pose jump" style={{ backgroundImage: 'url("' + asset(art) + '")' }} />
    </div>
  )
}
function Stage({
  id,
  historical = false,
  trial,
}: {
  id: NodeId
  historical?: boolean
  trial?: Book['draft']
}) {
  const { b, play, inspect, goto, live } = useLine()
  const state = statusOf(b, id, live),
    s = trial ?? b.draft,
    I = nodeIcon[id]
  const done = ['已完成', '已通过'].includes(state)
  const locked = fields[id].some(k => b.locks.includes(k))
  const art = id === 'art',
    actor = id === 'actor'
  const last = b.reviews[0]
  const reviews = validReview(b, last)
  const isReady = resolved(b, 'build') || !!live?.done.includes('build')
  if (
    id !== 'idea' &&
    !resolved(b, id) &&
    !live?.done.includes(id) &&
    (historical ||
      (b.job && !b.stamps[id]) ||
      (!b.job && !b.head && !b.stamps[id] && id === 'build' && b.mode !== 'pro'))
  ) {
    const running = live?.node === id
    return (
      <div className={'fl-unbuilt' + (running ? ' is-running' : '')}>
        <I />
        <b>{nodeTitle[id]}</b>
        <span>{running ? '制作中' : team[id]}</span>
      </div>
    )
  }
  const text = (
    {
      art: choices.landscape[s.landscape],
      actor: choices.actor[s.actor],
      loop: choices.voice[s.voice],
      map: choices.layout[s.layout] + ' · 六段',
    } as Partial<Record<NodeId, string>>
  )[id]
  const top = (
    <div className="fl-node-top">
      <I />
      <b>{nodeTitle[id]}</b>
      {id === 'build' &&
        (trial ? (
          <span className="lc-active">预览中</span>
        ) : (
          isReady && b.head !== 0 && <span className="fl-v">{ver(b.head)}</span>
        ))}
      <span className="fl-flex" />
      {done && !locked && <small className="fl-by">{team[id]}</small>}
      {locked && <LockKeyhole className="fl-lock" />}
      {done ? (
        <span className="fl-done" title={state}>
          <Check />
        </span>
      ) : (
        <span className={'fl-phase' + (state === '待拍板' || state === '待更新' ? ' needs' : '')}>
          {state}
        </span>
      )}
    </div>
  )
  if (id === 'idea')
    return (
      <div className="fl-idea">
        {top}
        <div className="fl-idea-copy">
          <b>{b.title}</b>
          <p>{b.brief}</p>
        </div>
        <div className="fl-idea-end">
          <span>{aims[b.goal]}</span>
          <PenLine />
        </div>
      </div>
    )
  if (id === 'build')
    return (
      <>
        {top}
        <div className="fl-composite">
          <Still
            spec={s}
            stage={0}
            time={131}
            live={!matchMedia('(prefers-reduced-motion:reduce)').matches}
            label="合成实机 · 闻风埠"
          />
          <button
            className="fl-cover-btn"
            disabled={!!b.job}
            onClick={() => play({ spec: s, demo: true })}
            title="观看完整演示"
            aria-label="观看完整演示"
          >
            <MonitorPlay />
            看演示
          </button>
        </div>
        <div className="fl-build-bottom">
          <div>
            <b>{b.title}</b>
            <span>{trial ? choices.voice[s.voice] : isReady ? '二次元动作冒险' : '未合成 · 设计预览'}</span>
          </div>
          <Btn
            kind="primary"
            disabled={!!b.job}
            icon={<Play fill="currentColor" />}
            onClick={() => play({ spec: s })}
          >
            {trial ? '试玩预览' : isReady ? '试玩' : '试走'}
          </Btn>
        </div>
      </>
    )
  if (id === 'test')
    return (
      <div className="fl-review-unit">
        <div className="fl-triptych fl-choices" aria-hidden="true">
          {(reviews ? last.candidates.map(k => k.spec.voice) : (['duet', 'tide', 'free'] as const)).map(
            (v, i) => {
              const Icon =
                reviews && last.lever !== 'mechanic'
                  ? last.lever === 'rhythm'
                    ? Timer
                    : last.lever === 'route'
                      ? Route
                      : SlidersHorizontal
                  : v === 'duet'
                    ? Undo2
                    : v === 'tide'
                      ? AudioLines
                      : MoveRight
              return (
                <i key={i} title={reviews ? last.candidates[i].label : choices.voice[v]}>
                  <Icon />
                  <span>{'ABC'[i]}</span>
                </i>
              )
            },
          )}
        </div>
        <div>
          <b>
            平行试玩 <small>{reviews ? '× ' + last.candidates.length : '待复验'}</small>
          </b>
          <span>
            {b.job && live?.tests
              ? live.tests + ' 局已完成'
              : reviews
                ? last.tests +
                  ' 局脚本测试 · ' +
                  (last.applied ? '已采纳' : last.pick ? '待选版' : '保留对照')
                : '对照输入 · 独立复验'}
          </span>
        </div>
        <button aria-label="进入平行试玩" className="fl-head-out" onClick={() => goto('parallel')}>
          <ArrowUpRight />
        </button>
      </div>
    )
  return (
    <>
      {top}
      <div className="fl-thumb">
        {art || actor ? (
          <img src={asset(art ? sky(s.landscape) : portrait(s.actor))} alt={text} draggable={false} />
        ) : id === 'loop' ? (
          <CoreVisual actor={s.actor} />
        ) : (
          <Still spec={s} stage={2} time={82} box guide label="白模试走与琴弦判定" />
        )}
        {id === 'map' && (
          <button
            className="fl-float-play"
            onClick={() => play({ spec: s, box: true })}
            aria-label="试玩关卡白模"
            title="试玩关卡白模"
          >
            <Play fill="currentColor" />
          </button>
        )}
      </div>
      <div className="fl-caption">
        <span title={team[id]}>{text}</span>
        {art ? (
          <em className={'fl-swatches ' + s.landscape}>
            <i />
            <i />
            <i />
            <i />
          </em>
        ) : (
          <button onClick={() => inspect(id)} aria-label={'编辑' + nodeTitle[id]}>
            <ChevronRight />
          </button>
        )}
      </div>
    </>
  )
}
