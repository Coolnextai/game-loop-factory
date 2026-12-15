import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  CloudCheck,
  CloudOff,
  Download,
  FolderOpen,
  History,
  Import,
  Layers,
  Maximize2,
  MessageSquareText,
  Minimize2,
  MonitorPlay,
  Orbit,
  PanelLeftClose,
  Play,
  Plus,
  Repeat2,
  Settings2,
  Split,
  Target,
  Workflow,
  ChartNoAxesCombined,
} from 'lucide-react'
import { Logo, Btn, IconBtn, Modal, message } from '../../components/ui.tsx'
import { useStudio } from '../../studio.tsx'
import { modes, type Mode } from '../../canvas/flow.ts'
import { modeIcon } from '../../canvas/context.tsx'
import { download } from '../../delivery.ts'
import { tune, newId, insert, tell, revise, step, commission, brief } from './producer.ts'
import { edition, current, checkFleetProject, type Ending, type FleetProject } from './record.ts'
import { prototypes, type Focus, type Device, verifyRound, summary } from '../bench/fleet.ts'
import { labels, DETAILS, MECHANICS, target, type Spec } from '../../../fleet/src/rules.ts'
import { FlightPreview, Parallel, portable, type Clip } from './Preview.tsx'
import { FleetBench, receipt } from './FleetBench.tsx'
import './fleet.css'
import { FleetGraph, departments, type GraphAction, type Dept } from './FleetGraph.tsx'
import { Workshop, Costs } from './Modules.tsx'
import { CIRCUITS, circuitNote } from '../../../fleet/src/harbor.ts'
import { fleetWorker } from 'playfold:fleet'
import type { FleetAudit } from '../../../fleet/src/audit.ts'
import { failedGates, reviewVersion } from '../bench/review.ts'
import { portBench } from '../../../fleet/src/portBench.ts'
import type { DuelSession, PortSession } from './record.ts'

type Popup =
  | 'export'
  | 'department'
  | 'request'
  | 'rule'
  | 'mechanism'
  | 'evolve'
  | 'production'
  | 'cost'
  | 'slice'
  | 'projects'
  | 'history'
  | 'mode'
  | 'spec'
  | 'media'
  | 'sound'
  | 'idea'
  | 'persist'
  | 'change'
  | 'core'
  | 'chapters'
type Surface = 'game' | 'graph' | 'parallel' | 'bench'

const themes = { amber: '木星暖光', ice: '冰蓝色调', eclipse: '暗面背光' }
const version = (n: number) => 'V' + String(n + 1).padStart(2, '0')
const surfaces: Record<Surface, string> = {
  game: '实机合成',
  graph: '创作管线',
  parallel: '平行试玩',
  bench: '质量 Bench',
}
function saveJSON(name: string, value: unknown) {
  download(name + '.json', new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }))
}
export function FleetDesk({ id }: { id: string }) {
  const ui = useStudio()
  const query = useMemo(() => new URLSearchParams(location.search), [])
  const root = ui.w.fleet?.projects.find(p => p.id === id)
  const [sample] = useState(() => root || commission(brief + ' 启用舰桥调度和回声港。', 'fleet-blackwake'))
  const p = root || sample
  const d = current(p)
  const [rail, sidebar] = useState(() => innerWidth > 990 && query.get('surface') !== 'game')
  const [surface, select] = useState<Surface>(() => {
    const s = query.get('surface') as Surface
    return Object.hasOwn(surfaces, s) ? s : 'graph'
  })
  const [popup, open] = useState<Popup>()
  const [stage, setStage] = useState(0)
  const [job, setJob] = useState<Dept>('art')
  const [full, maximize] = useState(query.get('play') === 'fleet' && surface === 'game')
  function expand(yes: boolean) {
    maximize(yes)
    if (narrow) sidebar(false)
    try {
      const url = new URL(location.href)
      if (yes) {
        url.searchParams.set('play', 'fleet')
        url.searchParams.set('surface', 'game')
      } else {
        url.searchParams.delete('play')
        url.searchParams.set('surface', surface)
      }
      history.replaceState(null, '', url)
    } catch {}
  }
  const [running, playing] = useState(false)
  const [white, prototype] = useState<Spec>()
  const [autostart, start] = useState<Clip | undefined>(
    query.get('play') === 'film'
      ? 'film'
      : d.duel && surface === 'game' && query.get('chapter') === 'duel'
        ? 'duel'
        : d.harbor && surface === 'game' && query.get('chapter') === 'port'
          ? 'port'
          : d.story && surface === 'game' && query.get('chapter') === 'pick'
            ? 'chapters'
            : undefined,
  )
  // Keep direct producer and history actions reloadable as well as toolbar actions.
  useEffect(() => {
    if (full || query.get('play') === 'film') return
    try {
      const url = new URL(location.href)
      url.searchParams.set('surface', surface)
      url.searchParams.delete('play')
      if (surface === 'game' && (autostart === 'port' || autostart === 'duel') && !white)
        url.searchParams.set('chapter', autostart)
      else if (autostart !== 'chapters' || surface !== 'game') url.searchParams.delete('chapter')
      if (url.href !== location.href) history.replaceState(history.state, '', url)
    } catch {}
  }, [surface, full, autostart, white])
  const [draft, edit] = useState<Spec>(d)
  const [input, change] = useState('')
  const [narrow, narrower] = useState(innerWidth < 991)
  const [hint, inform] = useState('')
  const [auditResult, setAudit] = useState<FleetAudit>()
  const wide = auditResult && JSON.stringify(auditResult.spec) === JSON.stringify(d) ? auditResult : undefined
  const [auditing, setAuditing] = useState(false)
  const auditTask = useRef<Worker | null>(null)
  const latest = useRef(p)
  latest.current = p
  useEffect(() => {
    setAudit(undefined)
    setAuditing(false)
    return () => {
      auditTask.current?.terminate()
      auditTask.current = null
    }
  }, [p.id, p.active])
  function audit(then?: (test: FleetAudit) => void) {
    if (auditTask.current) {
      inform('这版正做独立复验，完成后可在 Bench 查看。')
      return
    }
    const url = URL.createObjectURL(new Blob([fleetWorker], { type: 'text/javascript' }))
    const end = () => {
      auditTask.current?.terminate()
      auditTask.current = null
      setAuditing(false)
    }
    const fail = () => {
      end()
      inform('独立复验未完成，已保留原版。可从 Bench 重试。')
    }
    try {
      const task = new Worker(url)
      auditTask.current = task
      setAuditing(true)
      task.onmessage = ({ data }) => {
        if (auditTask.current !== task) return
        const value: FleetAudit | undefined = data.result
        if (
          !value ||
          (d.harbor && !value.port) ||
          (d.duel && !value.duel) ||
          JSON.stringify(value.spec) !== JSON.stringify(d)
        )
          return fail()
        end()
        setAudit(value)
        if (then && latest.current === p) then(value)
        else inform('独立复验完成，Bench 已更新。')
      }
      task.onerror = task.onmessageerror = () => {
        if (auditTask.current === task) fail()
      }
      task.postMessage(d)
    } catch {
      fail()
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  const last = useRef<HTMLDivElement>(null)
  const focus = useRef<HTMLTextAreaElement>(null)
  const importButton = useRef<HTMLInputElement>(null)
  const [session, reset] = useState(0)
  const [switchTo, confirmSwitch] = useState<() => void>()
  const ModeIcon = modeIcon[p.q.mode]
  const visible = surface === 'graph' || surface === 'game'
  const [custom, describe] = useState('')
  useEffect(() => {
    document.title = p.q.title + ' · Playfold'
    const fit = () => {
      narrower(innerWidth < 991)
      if (innerWidth < 991) sidebar(false)
    }
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [p.q.title])
  useEffect(() => {
    const list = last.current
    if (list && p.turns.length > 3) list.scrollTop = list.scrollHeight
  }, [p.turns, rail])
  useEffect(() => {
    if (!hint) return
    const timer = setTimeout(() => inform(''), 3500)
    return () => clearTimeout(timer)
  }, [hint])
  function commit(next: FleetProject) {
    try {
      if (root) ui.workspace(w => insert(w, next))
      else {
        const fork = { ...next, id: newId() }
        ui.workspace(w => insert(w, fork))
        ui.pipeline(fork.id)
      }
      return true
    } catch (e) {
      inform(message(e))
      return false
    }
  }
  function ensure(fn: () => void) {
    if (running) {
      confirmSwitch(() => fn)
      open('change')
    } else fn()
  }
  function show(s: Surface, scene?: Spec, clip?: Clip) {
    const handle = () => {
      const resume = visible && (s === 'graph' || s === 'game') && !scene && !white && !clip
      select(s)
      open(undefined)
      if (!resume) {
        playing(false)
        prototype(scene)
        start(clip)
        reset(x => x + 1)
      }
      if (narrow) sidebar(false)
      try {
        const url = new URL(location.href)
        url.searchParams.set('surface', s)
        url.searchParams.delete('play')
        url.searchParams.delete('chapter')
        if ((clip === 'port' || clip === 'duel') && s === 'game' && !scene)
          url.searchParams.set('chapter', clip)
        history.replaceState(null, '', url)
      } catch {}
    }
    if (running && (!visible || s === 'parallel' || s === 'bench' || white || scene || clip)) ensure(handle)
    else handle()
  }
  function reveal(which: Popup) {
    edit({ ...d })
    describe('')
    open(which)
  }
  function apply(spec: Spec, note = '调整实机', from = p) {
    try {
      const next = revise(from, spec, note)
      const outcome =
        spec.pursuit && !d.pursuit && spec.deep
          ? '撤离时水滴会折返两次。出现红线后，上下移动避开航迹。' +
            (spec.counter ? '每成功反制一次，就能带一枚幻影上艇，警报时按 Q 释放。' : '')
          : spec.counter && !d.counter
            ? '白线进入青区时按 Q 或点光球，可以将一次突袭引向幻影。评测里可看同航线对照。'
            : spec.deep && !d.deep
              ? '扫描水滴后，可提前知道第九波的首个目标。预撤一队会少一条指令。救援时减速接应，送信时加速过环。'
              : note.replace(/[，。！？、,!.?]+$/, '') + '。撤离目标为 ' + target(spec) + ' 艘。'
      if (commit(tell(next, version(next.active) + ' 已合成。' + outcome))) {
        prototype(undefined)
        start(undefined)
        reset(x => x + 1)
        playing(false)
        open(undefined)
        select('graph')
        if (narrow) sidebar(false)
      }
    } catch (e) {
      inform(message(e))
    }
  }
  function research(focus: Focus, from = p) {
    const next = step(from, focus, p.q.mode === 'auto')
    if (commit(next)) {
      playing(false)
      open(undefined)
      select('bench')
      prototype(undefined)
      start(undefined)
      if (narrow) sidebar(false)
    }
  }
  function finish(v: Device) {
    if (!root || white || !p.versions.some(x => edition(x.spec) === v.run)) return
    if (v.run !== edition(d)) return
    commit({ ...p, devices: [...p.devices, v].slice(-40) })
  }
  function ending(v: Ending) {
    if (!root || white || v.run !== edition(d)) return
    commit({ ...p, endings: [...(p.endings ?? []), v].slice(-40) })
  }
  function crossing(x: DuelSession) {
    if (!root || white || x.run !== edition(d)) return
    commit({ ...p, duels: [...(p.duels || []), x].slice(-8) })
  }
  function passage(x: PortSession) {
    if (!root || white || x.run !== edition(d)) return
    commit({ ...p, passages: [...(p.passages || []), x].slice(-16) })
  }
  function node(k: GraphAction) {
    if (Object.hasOwn(departments, k)) {
      setJob(k as Dept)
      open('department')
      return
    }
    switch (k) {
      case 'duel':
        show('game', undefined, 'duel')
        return
      case 'port':
        show('game', undefined, 'port')
        return
      case 'parallel':
        show('parallel')
        return
      case 'bench':
        show('bench')
        return
      case 'synthesis':
        if (d.story) open('chapters')
        else show('game')
        return
      case 'idea':
      case 'core':
        reveal(k)
        return
      case 'history':
      case 'request':
      case 'production':
      case 'cost':
      case 'mechanism':
      case 'slice':
      case 'evolve':
        open(k)
    }
  }
  function refine(from = p, approve = false, test = wide) {
    if (!d.harbor) {
      open('evolve')
      return
    }
    if (!test?.port) {
      inform('正在用 256 条独立航线复验新规则。')
      audit(x => refine(from, approve, x))
      return
    }
    const b = test.port
    const note =
      CIRCUITS[b.base.grid] +
      ' ' +
      b.base.rate +
      '% → ' +
      CIRCUITS[b.alt.grid] +
      ' ' +
      b.alt.rate +
      '%。配对改善 ' +
      b.gained +
      ' 局，退步 ' +
      b.lost +
      ' 局。'
    const ratings = p.reviews[edition(d)]
    const gates = ratings ? failedGates({ version: reviewVersion, edition: edition(d), ratings }) : []
    if (gates.length || !test.campaign?.replay) {
      commit(tell(from, note + '本版仍有未通过的验收项，先保留原版。'))
      open('evolve')
    } else if (b.adopt && (approve || p.q.mode === 'auto')) {
      ensure(() => apply({ ...d, grid: b.alt.grid }, '内容复验 · ' + note, from))
    } else {
      const reply = b.adopt ? '候选通过复验，等待确认。' : '保留当前供电规则。' + b.veto.join('，') + '。'
      commit(tell(from, note + reply))
      open('evolve')
    }
  }
  function send(text: string) {
    const s = text.trim()
    if (!s) return
    change('')
    const a = tell(p, s, 'user')
    const answer = (t: string) => commit(tell(a, t))
    if ((d.harbor || d.duel) && /独立复验|大样本|256\s*条航线/.test(s)) {
      ensure(() => {
        show('bench')
        audit()
      })
    } else if (/^(打开|查看|显示|回到)?(制作管线|创作管线|管线全图|内容制作|玩法原型|玩法设计)$/.test(s)) {
      setStage(/内容/.test(s) ? 2 : /玩法/.test(s) ? 1 : 0)
      show('graph')
    } else if (/内容.*(进化|优化一轮|复验)|进化.*内容|接驳.*(进化|复验)/.test(s)) {
      refine(a)
    } else if (d.duel && /^(打开|看看|看|进入|试玩|开始|驾驶)?(近舰交锋|归航号|断列|近舰战斗)$/.test(s)) {
      show('game', undefined, 'duel')
    } else if (d.harbor && /^(打开|看看|看|进入|试玩|开始)?(回声港|进港|战后推演|第四章)$/.test(s)) {
      show('game', undefined, 'port')
    } else if (/^(打开|看|试听)(中文配音|配音|通讯)$/.test(s)) node('speech')
    else if (/进化|优化一轮|再来一轮|创造玩法|自主创/.test(s)) {
      ensure(() =>
        research(/指令|联动|经济/.test(s) ? 'economy' : /临界|时机/.test(s) ? 'timing' : 'survival', a),
      )
    } else if (d.story && /^(开始|打开|试玩|进入)?(近距接触|接触艇|驾驶段|第一章|第一关)/.test(s))
      show('game', undefined, 'contact')
    else if (d.story && /^(开始|打开|试玩|进入|看|播放)?(水滴转向|首次撞击|第一次撞击|02\s*A)/i.test(s))
      show('game', undefined, 'incident')
    else if (d.story && /^(开始|打开|试玩|进入)?(第二章|舰队指挥|指挥段|02\s*B)/i.test(s))
      show('game', undefined, 'handover')
    else if (d.story && /^(开始|打开|试玩|进入)?(折返救援|救援线|救援段)/.test(s))
      show('game', undefined, 'return')
    else if (d.story && /^(开始|打开|试玩|进入)?(送出记录|送信线|送信段)/.test(s))
      show('game', undefined, 'carry')
    else if (d.story && /演练|战术指挥/.test(s)) show('game', undefined, 'play')
    else if (/(观战|看电影|放映|镜头回放)/.test(s)) {
      show('game', undefined, 'film')
    } else if (/平行|对照|对比/.test(s)) {
      show('parallel')
    } else if (/评测|复验|bench|有提升|更好玩|质量报告/i.test(s)) {
      const r = p.rounds.at(-1)
      if (r) answer(summary(verifyRound(r)) + '真人乐趣仍待独立试玩。')
      show('bench')
    } else if (/白模/.test(s)) {
      const index = /[a-c]/i.exec(s)?.[0]?.toUpperCase()
      show('game', { ...d, mechanic: prototypes['ABC'.indexOf(index || '-')] || d.mechanic }, 'play')
    } else if (/导出/.test(s)) open('export')
    else if (/^(开始|打开|试玩|接管|实机|继续战役)/.test(s))
      show('game', undefined, d.story ? 'campaign' : 'play')
    else {
      const next = tune(d, s)
      if (edition(next) !== edition(d)) ensure(() => apply(next, s.slice(0, 80), a))
      else if (/怎么玩|怎么操作|规则|手册/.test(s))
        answer(
          (d.story ? 'WASD 或拖动驾驶，按住空格推进。' : '') +
            DETAILS[d.mechanic] +
            '按 1–5 散阵，Q 排除假航迹，空格释放回响。' +
            (d.counter ? '白线进入青区时校时，可以引开一次突袭。' : ''),
        )
      else
        answer(
          '当前舰队模块支持调整时机、目标、航线、光照、火光和音量。试试“换条航线，节奏慢一点”或“按 Bench 进化一轮”。',
        )
    }
  }
  function exportItem(k: 'game' | 'project' | 'report') {
    if (k === 'game')
      download(
        p.q.title + '-' + version(p.active) + '.html',
        new Blob([portable(d)], { type: 'text/html;charset=utf-8' }),
      )
    else if (k === 'project') saveJSON(p.q.title + '.playfold', p)
    else saveJSON(p.q.title + '-Bench', receipt(p, wide))
    open(undefined)
  }
  async function restore(file: File) {
    try {
      if (file.size > 3e6) throw Error('请选择 3 MB 内的舰队项目。')
      const incoming = JSON.parse(await file.text())
      checkFleetProject(incoming)
      const x = { ...incoming, id: newId() }
      ui.workspace(w => insert(w, x))
      ui.pipeline(x.id)
    } catch (e) {
      inform(message(e))
    }
  }
  const advanceVersion = (v: number) =>
    ensure(() => {
      if (commit({ ...p, active: v })) {
        open(undefined)
        select('graph')
        prototype(undefined)
        start(undefined)
        playing(false)
        reset(x => x + 1)
      }
    })
  function modal() {
    if (!popup) return null
    const dismiss = () => open(undefined)
    function box(name: string, children: ReactNode, footer?: ReactNode, width = 486) {
      return (
        <Modal title={name} dismiss={dismiss} width={width} footer={footer}>
          <div className="bw-form">{children}</div>
        </Modal>
      )
    }
    const option = (icon: ReactNode, title: string, sub: string, fn: () => void, on = false) => (
      <button key={title + sub} className="bw-option" onClick={fn}>
        {icon}
        <span>
          <b>{title}</b>
          <small>{sub}</small>
        </span>
        {on ? <Check /> : <ChevronRight />}
      </button>
    )
    if (popup === 'department')
      return (
        <Workshop
          p={p}
          job={job}
          close={dismiss}
          preview={k => {
            dismiss()
            show('game', undefined, k)
          }}
          apply={(spec, note) => ensure(() => apply(spec, note))}
        />
      )
    if (popup === 'cost')
      return (
        <Costs
          p={p}
          close={dismiss}
          save={x => {
            if (commit({ ...p, costs: [...(p.costs || []).filter(v => v.run !== x.run), x] })) {
              dismiss()
              inform('已保存该版本的复做记录')
            }
          }}
        />
      )
    if (popup === 'request')
      return box(
        '用户创意',
        <>
          <h3>{p.q.title}</h3>
          <p>{p.q.brief}</p>
        </>,
        <Btn icon={<ArrowRight />} onClick={() => reveal('idea')}>
          查看制作人分派
        </Btn>,
      )
    if (popup === 'rule') {
      const i = prototypes.indexOf(draft.mechanic)
      return box(
        '玩法 ' + 'ABC'[i] + ' · ' + labels[draft.mechanic],
        <>
          <p>{DETAILS[draft.mechanic]}</p>
          <h3>验证目标</h3>
          <p>
            {
              [
                '比较分散下令与集中保护的损失。',
                '验证一次指令能否兼顾相邻两队。',
                '检验晚一点下令换回指令是否值得冒险。',
              ][i]
            }
          </p>
        </>,
        <>
          <Btn onClick={() => show('parallel')} icon={<Split />}>
            平行试玩
          </Btn>
          <Btn kind="primary" icon={<Play />} onClick={() => show('game', draft, 'play')}>
            试玩白模 {'ABC'[i]}
          </Btn>
        </>,
      )
    }
    if (popup === 'mechanism')
      return box(
        '玩法 RSI',
        <>
          <p>在相同来袭顺序下更换指挥机制。先筛选候选，再用未参与筛选的航线复验。</p>
          {p.rounds.length > 0 && <p>上轮结果　{summary(verifyRound(p.rounds.at(-1)!))}</p>}
          {(['timing', 'survival', 'economy'] as const).map((k, i) =>
            option(
              <Repeat2 />,
              ['临界时机', '更多生还', '联动省指令'][i],
              ['比较时机收益与容错', '减少编队损失', '验证能否用更少指令照顾更多编队'][i],
              () => ensure(() => research(k)),
            ),
          )}
        </>,
        <Btn onClick={() => show('bench')}>查看评测依据</Btn>,
      )
    if (popup === 'evolve') {
      if (!d.harbor)
        return box(
          '内容 RSI',
          <p>接入战后推演，才能比较八座航站的接人、送信与供电规则。</p>,
          <Btn
            kind="primary"
            onClick={() =>
              ensure(() => apply({ ...d, story: true, harbor: true, grid: 'standard' }, '接入回声港'))
            }
          >
            加入回声港
          </Btn>,
        )
      const b = wide?.port ?? portBench(d)
      return box(
        '内容 RSI · 回声港',
        <>
          <p>
            {wide ? '独立复验 · 256 条航线' : '快速检查 · 24 条航线'}
            。比较资源分配带来的收益，同时检查不操作能否通关。
          </p>
          {!wide && (
            <Btn disabled={auditing} onClick={() => audit()}>
              {auditing ? '正在复验…' : '复验 256 条航线'}
            </Btn>
          )}
          {[b.base, b.alt].map((r, i) => (
            <div key={r.grid}>
              <div className="bf-data">
                <b>
                  {i ? '候选' : '当前'} · {CIRCUITS[r.grid]}
                </b>
                <span>
                  {r.wins} / {r.n} 达标
                </span>
              </div>
              <p>{circuitNote[r.grid]}</p>
            </div>
          ))}
          <p>
            改善 {b.gained} 局，退步 {b.lost} 局。
            {b.adopt ? '通过复验。' : '保留当前方案。' + b.veto.join('，') + '。'}
          </p>
        </>,
        <>
          <Btn onClick={() => show('bench')}>查看全部证据</Btn>
          <Btn
            kind="primary"
            disabled={auditing}
            onClick={() => (b.adopt ? refine(p, true) : show('game', { ...d, grid: b.alt.grid }, 'port'))}
          >
            {b.adopt ? (wide ? '采用候选' : '独立复验后再决定') : '试飞候选'}
          </Btn>
        </>,
      )
    }
    if (popup === 'slice')
      return box(
        '代表关卡与品质目标',
        <>
          <p>
            {d.duel
              ? '接触艇取得信号后，驾驶归航号回收救生舱和航迹，随后指挥五支编队突围。'
              : '接触艇取得信号，指挥五支编队突围，再决定折返救援或送出记录。'}
            {d.harbor ? '战后推演把撤离资源带进八座航站。' : ''}
          </p>
          <div className="bf-data">
            <b>可玩性</b>保住至少 {target(d)} 艘，验证选择的后果
          </div>
          <div className="bf-data">
            <b>表现力</b>通讯可辨，关键航门不被遮挡
          </div>
          <div className="bf-data">
            <b>工程质量</b>输入可复现，设备目标 30 FPS
          </div>
        </>,
        <>
          <Btn onClick={() => node('director')}>编辑关卡</Btn>
          <Btn kind="primary" onClick={() => node('synthesis')}>
            章节试玩
          </Btn>
        </>,
      )
    if (popup === 'production') {
      const report = receipt(p, wide)
      return box(
        '正式生产 · 验收依据',
        <>
          <p>
            {report.domains.every(k => report.findings[k].state === 'pass')
              ? '本版六项记录已通过，建议由制作人复核后安排生产。'
              : '需要复核的项目会保留在当前版本，补足证据后再决定是否扩大制作。'}
          </p>
          {report.domains.map((k, i) => (
            <div className="bf-data" key={k}>
              <b>
                {(
                  {
                    fun: '玩家反馈',
                    gameplay: '可玩性',
                    visual: '画面',
                    audio: '声音',
                    engineering: '工程',
                    production: '复做',
                  } as Record<string, string>
                )[k] || i + 1}
              </b>
              {report.findings[k].summary}
            </div>
          ))}
        </>,
        <>
          <Btn onClick={() => open('cost')}>记录复做成本</Btn>
          <Btn kind="primary" onClick={() => open('export')}>
            导出切片
          </Btn>
        </>,
      )
    }
    if (popup === 'change')
      return box(
        '结束这次试玩？',
        <p>战役可以从最近的章节检查点继续。演练与白模的进行中对局将结束。</p>,
        <>
          <Btn onClick={dismiss}>取消</Btn>
          <Btn
            kind="primary"
            onClick={() => {
              playing(false)
              open(undefined)
              switchTo?.()
            }}
          >
            结束并继续
          </Btn>
        </>,
      )
    if (popup === 'persist')
      return box(
        '项目存储',
        <>
          <p>{root ? ui.boot.mode + ' · ' + ui.saveStatus : '当前为内置样板，修改时另存项目。'}</p>
          <p>项目记录分支、版本和评测。战役检查点保留在本浏览器。</p>
        </>,
      )
    if (popup === 'projects')
      return box(
        '切换项目',
        <>
          {(ui.w.fleet?.projects || []).map(x =>
            option(
              <Orbit />,
              x.q.title,
              '3D 舰队 · ' + version(x.active) + ' · ' + labels[current(x).mechanic],
              () => ensure(() => ui.pipeline(x.id)),
              x.id === id,
            ),
          )}
          {!root && option(<Orbit />, '末日战役', '3D 舰队样板', dismiss, true)}
          {ui.w.pipeline?.projects.map(x =>
            option(<Workflow />, x.q.title, '多玩法工作台', () => ensure(() => ui.pipeline(x.id))),
          )}
          {option(<Workflow />, '星海来信', '双船冒险样板', () => ensure(() => ui.pipeline('voyage')))}
          <input
            hidden
            type="file"
            accept=".json,.playfold"
            ref={importButton}
            onChange={e => {
              const file = e.target.files?.[0]
              if (file) void restore(file)
            }}
          />
        </>,
        <>
          <Btn icon={<Import />} onClick={() => importButton.current?.click()}>
            导入舰队项目
          </Btn>
          <Btn icon={<Plus />} kind="primary" onClick={() => ensure(() => ui.pipeline('tide', {}))}>
            新建需求
          </Btn>
        </>,
      )
    if (popup === 'mode')
      return box(
        '制作模式',
        (['auto', 'director', 'pro'] as Mode[]).map((v, i) => {
          const Icon = modeIcon[v]
          return option(
            <Icon />,
            modes[v],
            ['评测后自动合入通过复验的玩法', '新规则经你确认后合入', '开放节奏、撤离目标、特效与声音参数'][i],
            () => {
              commit({ ...p, q: { ...p.q, mode: v } })
              dismiss()
            },
            p.q.mode === v,
          )
        }),
      )
    if (popup === 'export')
      return box(
        '导出项目',
        <>
          {option(<MonitorPlay />, '可玩游戏', '单文件 HTML · 实机、配乐、通讯与观战', () =>
            exportItem('game'),
          )}
          {option(<FolderOpen />, 'Playfold 项目', '可在支持舰队模块的创作台重新导入', () =>
            exportItem('project'),
          )}
          {option(<ChartNoAxesCombined />, 'Game Quality Bench', '评测、逐条航线与复验结果', () =>
            exportItem('report'),
          )}
        </>,
      )
    if (popup === 'chapters') {
      const go = (clip: Clip) => () => {
        open(undefined)
        show('game', undefined, clip)
      }
      return box(
        '章节试玩',
        <>
          {option(<Play />, '完整战役', '从当前进度开始，可保存检查点', go('campaign'))}
          {option(
            <Orbit />,
            '01　近距接触',
            d.deep ? '校准至少两处，近距扫描镜面' : '驾驶接触艇，校准三个航标',
            go('contact'),
          )}
          {option(
            <MonitorPlay />,
            '02 A　水滴转向',
            d.duel ? '从首次撞击前开始，随后进入近舰交锋' : '从第一次撞击前开始，随后接管舰队',
            go('incident'),
          )}
          {d.duel && option(<Orbit />, '02 B　近舰交锋', '驾驶归航号，回波破障、侧闪与救援', go('duel'))}
          {option(
            <Target />,
            d.duel ? '02 C　舰队指挥' : '02 B　舰队指挥',
            d.deep ? '第四波后分流指挥，第八波后可预撤一队' : '应对智子干扰，在第四波后选择新策略',
            go('handover'),
          )}
          {option(
            <Repeat2 />,
            '03 A　折返救援',
            d.deep ? '靠近接应点前减速，带回更多失联舰' : '穿越残骸，通过五个接应点',
            go('return'),
          )}
          {option(
            <ArrowRight />,
            '03 B　送出记录',
            d.deep ? '加速过环，争取更长的通讯时间' : '用推进与接力延长通讯时间',
            go('carry'),
          )}
          {d.harbor &&
            option(<Orbit />, '04　回声港', '战后推演 · 沿河飞过八站，在接人、送信和充能间取舍', go('port'))}
          <p>
            {d.pursuit && d.deep ? '撤离时水滴会折返两次，留意红色航迹。' : ''}
            单章试玩会先模拟前序战况，不改动完整战役进度。
          </p>
        </>,
      )
    }
    if (popup === 'history')
      return box(
        '制作记录',
        p.versions
          .map((v, i) =>
            option(
              <History />,
              version(i) + ' · ' + labels[v.spec.mechanic],
              v.note,
              () => advanceVersion(i),
              i === p.active,
            ),
          )
          .reverse(),
      )
    if (popup === 'idea')
      return box(
        'AI 制作人 · 体验目标',
        <>
          <h3>{p.q.title}</h3>
          <p>{p.q.brief}</p>
          <h3>乐趣假设</h3>
          <p>
            {d.story ? '把驾驶精度换成指挥资源，让撤离时的救援选择承担前面失联的代价。' : ''}
            {d.pursuit && d.counter && d.deep
              ? '把反制智子的成果带入两次追击，给玩家用空间换时间的选择。'
              : ''}
            {d.harbor ? '把余下的幻影兑换为接头，判断提前透支电量能否同时保住乘员与记录。' : ''}
            选择保留指令还是提前散阵，掌握时机能救下更多战舰。脚本先查策略差异，再由玩家反馈是否愿意重试。
          </p>
          <h3>本轮分工</h3>
          <p>
            游戏设计师负责三套规则和各自的白模，先在相同航线上平行试玩。
            {d.story ? '关卡、美术、程序与声音按确认的机制合成实机。' : ''}Bench 分开记录脚本和人工证据。
            {d.harbor ? '内容 RSI 根据独立复验决定是否更换供电规则。' : ''}
          </p>
        </>,
      )
    const pro = p.q.mode === 'pro'
    const deck = popup === 'spec',
      rules = popup === 'core' || deck
    const slider = (
      name: string,
      k: 'gain' | 'activity' | 'tempo' | 'goal',
      min: number,
      max: number,
      step: number,
      format: (v: number) => string,
    ) => (
      <label>
        {name}
        <span>{format(draft[k])}</span>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={draft[k]}
          onChange={e => edit({ ...draft, [k]: +e.target.value })}
        />
      </label>
    )
    const pct = (v: number) => Math.round(100 * v) + '%'
    return box(
      { spec: '制作设置', media: '美术与特效', sound: '音乐与音效', core: '核心玩法' }[popup],
      <>
        {rules && (
          <>
            <label>
              切片范围
              <select
                value={draft.deep ? (draft.pursuit ? 3 : 2) : Number(!!draft.story)}
                onChange={e =>
                  edit({
                    ...draft,
                    story: !!+e.target.value,
                    deep: +e.target.value >= 2,
                    pursuit: +e.target.value === 3,
                    harbor: !!+e.target.value && draft.harbor,
                    duel: !!+e.target.value && draft.duel,
                  })
                }
              >
                <option value="3">完整战役 · 水滴追击</option>
                <option value="2">进阶战役 · 扫描与预撤</option>
                <option value="1">基础战役 · 两条撤离线</option>
                <option value="0">仅战术演练</option>
              </select>
            </label>
            <label>
              玩法机制
              <select
                value={draft.mechanic}
                onChange={e => edit({ ...draft, mechanic: e.target.value as Spec['mechanic'] })}
              >
                {MECHANICS.map(k => (
                  <option key={k} value={k}>
                    {labels[k]}
                  </option>
                ))}
              </select>
            </label>
            <p>{DETAILS[draft.mechanic]}</p>
            {draft.story && (
              <label>
                战后推演
                <select
                  value={draft.harbor ? draft.grid || 'standard' : 'off'}
                  onChange={e =>
                    edit({
                      ...draft,
                      harbor: e.target.value !== 'off',
                      grid: e.target.value === 'off' ? undefined : (e.target.value as Spec['grid']),
                    })
                  }
                >
                  <option value="off">关闭</option>
                  {Object.entries(CIRCUITS).map(([k, v]) => (
                    <option key={k} value={k}>
                      回声港 · {v}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              应对干扰
              <select
                value={Number(!!draft.counter)}
                onChange={e => edit({ ...draft, counter: !!+e.target.value })}
              >
                <option value="1">反制智子 · 幻影诱导</option>
                <option value="0">普通校时 · 辨明目标</option>
              </select>
            </label>
            <label>
              战役难度
              <select value={Number(draft.hard)} onChange={e => edit({ ...draft, hard: !!+e.target.value })}>
                <option value="0">标准</option>
                <option value="1">绝境</option>
              </select>
            </label>
            {pro && (
              <>
                {slider('基础撤离目标', 'goal', 800, 2000, 50, n => n + ' 艘')}
                {slider('突袭节奏', 'tempo', 0.72, 1.35, 0.01, pct)}
              </>
            )}
          </>
        )}
        {(deck || popup === 'media') && (
          <>
            <label>
              场景光照
              <select
                value={draft.light}
                onChange={e => edit({ ...draft, light: e.target.value as Spec['light'] })}
              >
                {Object.entries(themes).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            {(pro || !deck) && slider('爆炸强度', 'activity', 0.2, 1.6, 0.05, pct)}
          </>
        )}
        {(deck || popup === 'sound') && (
          <>
            {slider('起始音量', 'gain', 0, 1, 0.05, pct)}
            {draft.story && (
              <label>
                舰队通讯
                <select
                  value={Number(draft.voice !== false)}
                  onChange={e => edit({ ...draft, voice: +e.target.value ? undefined : false })}
                >
                  <option value="1">中文配音与字幕</option>
                  <option value="0">仅字幕</option>
                </select>
              </label>
            )}
          </>
        )}
        <label>
          局部修改
          <input
            value={custom}
            maxLength={120}
            onChange={e => describe(e.target.value)}
            placeholder="例如换条航线，节奏慢一点"
          />
        </label>
      </>,
      <>
        <Btn onClick={dismiss}>取消</Btn>
        <Btn
          kind="primary"
          onClick={() => {
            const next = tune(draft, custom)
            if (edition(next) === edition(d)) {
              inform('尚无可应用的修改，请直接调整参数。')
              return
            }
            const editNote =
              !!draft.pursuit !== !!d.pursuit
                ? draft.pursuit
                  ? '水滴折返'
                  : '关闭追击'
                : draft.counter !== d.counter
                  ? draft.counter
                    ? '反制智子'
                    : '恢复普通校时'
                  : popup === 'sound'
                    ? '起始音量 ' +
                      pct(next.gain) +
                      (next.story ? (next.voice === false ? ' · 仅字幕' : ' · 中文配音') : '')
                    : '调整 ' + labels[next.mechanic] + ' · ' + themes[next.light]
            ensure(() => apply(next, custom || editNote))
          }}
        >
          合成新版本
        </Btn>
      </>,
    )
  }

  const graph = (
    <FleetGraph
      project={p}
      full={full}
      stage={stage}
      setStage={setStage}
      onNode={node}
      onPlay={(m, white) => {
        if (white) show('game', { ...d, mechanic: m }, 'play')
        else {
          edit({ ...d, mechanic: m })
          open('rule')
        }
      }}
    />
  )
  const controls = (
    <div className="bw-bar" inert={full}>
      <div>
        <span className="bw-title">
          <MonitorPlay />
          {white ? (autostart === 'port' ? '接驳候选' : '关卡白模') : surfaces[surface]}
        </span>
        <span className="bw-muted">
          {version(p.active)}　{labels[(white || d).mechanic]}
        </span>
      </div>
      <div>
        {surface !== 'graph' && (
          <button onClick={() => show('graph')}>
            <Workflow />
            管线全图
          </button>
        )}
        {d.story && visible && !white && (
          <button className="bw-chapter" onClick={() => open('chapters')}>
            <Layers />
            章节试玩
          </button>
        )}
        {surface !== 'parallel' && (
          <button className="bw-optional" onClick={() => show('parallel')}>
            <Split />
            平行试玩
          </button>
        )}
        {surface !== 'bench' && (
          <button className="bw-optional" onClick={() => show('bench')}>
            <ChartNoAxesCombined />
            质量 Bench
          </button>
        )}
        {white ? (
          <Btn
            icon={<Check />}
            kind="tint"
            onClick={() =>
              ensure(() =>
                apply(
                  white,
                  autostart === 'port'
                    ? '手动选用 · ' + CIRCUITS[white.grid || 'standard']
                    : '采用白模 · ' + labels[white.mechanic],
                ),
              )
            }
          >
            {autostart === 'port' ? '手动采用候选' : '采用玩法'}
          </Btn>
        ) : (
          surface !== 'game' && (
            <Btn
              kind="primary"
              icon={<Play />}
              onClick={() => show('game', undefined, !running && d.story ? 'campaign' : undefined)}
            >
              试玩实机
            </Btn>
          )
        )}
        {visible && (
          <IconBtn label="放大游戏" onClick={() => expand(true)}>
            <Maximize2 />
          </IconBtn>
        )}
      </div>
    </div>
  )
  const blocked = !!popup || (rail && narrow && !full)
  return (
    <div className="fl-studio pf-studio bw">
      <div className={'fl-shell pf-shell' + (full ? ' bw-theater' : '')} inert={!!popup}>
        <header className="fl-top pf-top" inert={full}>
          <div className="fl-brand">
            <button
              className="pf-rail-switch"
              onClick={() => sidebar(!rail)}
              aria-label={rail ? '收起制作人对话' : '展开制作人对话'}
            >
              <MessageSquareText />
            </button>
            <Logo />
            <span className="pf-workname">创作台</span>
            <i />
            <button
              className="fl-name"
              onClick={() => open('projects')}
              aria-label={'切换项目 · ' + p.q.title}
            >
              <b>{p.q.title}</b>
              <ChevronDown />
            </button>
            <IconBtn
              label="新建需求"
              className="fl-add"
              onClick={() => ensure(() => ui.pipeline('tide', {}))}
            >
              <Plus />
            </IconBtn>
            <button className={'fl-saved' + (ui.error ? ' issue' : '')} onClick={() => open('persist')}>
              {ui.error ? <CloudOff /> : <CloudCheck />}
              <span>{root ? ui.saveStatus : '样板'}</span>
            </button>
          </div>
          <div className="fl-head-actions">
            <button onClick={() => open('mode')} className="fl-mode" aria-label={modes[p.q.mode]}>
              <ModeIcon />
              <span>{modes[p.q.mode]}</span>
              <ChevronDown />
            </button>
            <IconBtn label="制作设置" className="pf-config" onClick={() => reveal('spec')}>
              <Settings2 />
            </IconBtn>
            <Btn
              className="fl-export pf-export"
              icon={<Download />}
              aria-label="导出项目"
              onClick={() => open('export')}
            >
              <span>导出</span>
            </Btn>
          </div>
        </header>
        <div className={'pf-deskline' + (rail ? ' rail-open' : '') + (narrow && rail ? ' rail-drawer' : '')}>
          {narrow && rail && (
            <button aria-label="关闭对话抽屉" className="pf-chatShade" onClick={() => sidebar(false)} />
          )}
          <aside className="pf-rail" hidden={!rail || full} aria-label="制作人对话">
            <div className="pr-title">
              <div className="pr-badge">
                <Workflow />
              </div>
              <strong>AI 制作人</strong>
              <div className="pr-buttons">
                <button aria-label="收起对话" onClick={() => sidebar(false)}>
                  <PanelLeftClose />
                </button>
              </div>
            </div>
            <div className="pr-log" ref={last} aria-live="polite">
              {p.turns.map((x, j) => (
                <div key={j} className={'pr-message is-' + x.from}>
                  {x.from === 'producer' && <b>制作人</b>}
                  <p>{x.text}</p>
                </div>
              ))}
              <button className="pr-task" onClick={() => show('bench')}>
                <ChartNoAxesCombined />
                <span>
                  查看复验证据
                  <small>
                    {p.versions.length} 个版本　·　{p.rounds.length} 轮评测
                  </small>
                </span>
                <ArrowRight />
              </button>
            </div>
            <div className="pr-bottom">
              <div className="pr-short">
                {(d.duel
                  ? ['试玩近舰交锋', '玩法进化', '独立复验']
                  : d.harbor
                    ? ['试玩回声港', '玩法进化', '内容进化']
                    : [d.story ? '试玩救援线' : '节奏慢一点', '换条航线', '进化一轮']
                ).map(t => (
                  <button
                    key={t}
                    onClick={() => {
                      change(t)
                      focus.current?.focus()
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <form
                className="pr-editor"
                onSubmit={e => {
                  e.preventDefault()
                  send(input)
                }}
              >
                <textarea
                  rows={3}
                  ref={focus}
                  maxLength={600}
                  value={input}
                  onChange={e => change(e.target.value)}
                  aria-label="给制作人发消息"
                  placeholder="描述你想调整的玩法、光照或声音…"
                  onKeyDown={e => {
                    if (
                      e.key === 'Enter' &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing &&
                      e.nativeEvent.keyCode !== 229
                    ) {
                      e.preventDefault()
                      send(input)
                    }
                  }}
                />
                <div className="pr-tools">
                  <button type="button" className="pr-config" onClick={() => reveal('spec')}>
                    舰队模块 · 本地规则
                  </button>
                  <button
                    className="pr-send"
                    type="submit"
                    aria-label="发送给制作人"
                    disabled={!input.trim()}
                  >
                    <ArrowUp />
                  </button>
                </div>
              </form>
            </div>
          </aside>
          <main className="pf-area bw-area">
            {controls}
            {visible ? (
              <div className={'bw-stage' + (surface === 'graph' ? ' graph' : '')}>
                <div className={'bw-view' + (full ? ' bw-max' : '')}>
                  <FlightPreview
                    key={session}
                    slot={white && autostart === 'port' ? p.id + ':preview' : p.id}
                    d={white || d}
                    white={!!white && autostart !== 'port'}
                    blocked={blocked}
                    start={autostart}
                    onExpand={() => expand(!full)}
                    onRun={finish}
                    onEnding={ending}
                    onHarbor={passage}
                    onDuel={crossing}
                    onPlay={playing}
                  />
                  {full && (
                    <button
                      className="bw-restore"
                      title="返回创作台"
                      aria-label="返回创作台"
                      onClick={() => expand(false)}
                    >
                      <Minimize2 />
                    </button>
                  )}
                </div>
                {surface === 'graph' && graph}
              </div>
            ) : (
              <div className="bw-review">
                {surface === 'parallel' ? (
                  <Parallel d={d} tryIt={s => show('game', s, 'play')} />
                ) : (
                  <FleetBench
                    p={p}
                    apply={s => apply(s, '采用复验候选')}
                    save={() => exportItem('report')}
                    step={v => research(v)}
                    review={(r, c) =>
                      commit({
                        ...p,
                        reviews: { ...p.reviews, [edition(d)]: r },
                        inspections: { ...p.inspections, [edition(d)]: c },
                      })
                    }
                    playDuel={() => show('game', undefined, 'duel')}
                    playPort={() => show('game', undefined, 'port')}
                    wide={wide}
                    audit={() => audit()}
                    auditing={auditing}
                    evolve={() => open('evolve')}
                    tryIt={s => show('game', s, 'play')}
                  />
                )}
              </div>
            )}
          </main>
        </div>
      </div>
      {modal()}
      {hint && (
        <div className="bw-toast" role="status">
          {hint}
        </div>
      )}
    </div>
  )
}
