import { queueMedia } from './commissionMedia.ts'
import { fetchArt } from '../tide/art.ts'
import { briefing, qualityBench, prototypeBench } from './bench/report.ts'
import { sampleBrowser } from './bench/screen.ts'
import { focusOf } from './bench/guidance.ts'
import { discoveryAnswer } from './bench/discoveryNote.ts'
import {
  creationIntent,
  createIssue,
  createMechanic,
  benchIntent,
  evolveFromBench,
  recordBench,
} from './bench/actions.ts'
import {
  edition,
  productionText,
  applyPlan,
  currentBook,
  briefSpec,
  saveBook,
  representative,
} from './production.ts'
import { experienceGoal, probeText, coreName, coreReason } from './prototype.ts'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUp,
  Check,
  LoaderCircle,
  MessageCirclePlus,
  PanelLeftClose,
  SlidersHorizontal,
  Square,
  Workflow,
} from 'lucide-react'
import { generateFile } from './mediaTools.ts'
import { useCatalog } from './MediaBench.tsx'
import { type FileAsset, slots } from '../tide/media.ts'
import { pickTool, requestedMedia, materialChange, reportFiles } from './materials.ts'
import {
  coreSwitch,
  optimizeCount,
  changeMode,
  focusRequest,
  directPatch,
  lockInstruction,
  reportProduction,
  onlyDraft,
} from './conversation.ts'
import { axes, labels } from '../tide/design.ts'
import { modes, uid, ver } from '../canvas/flow.ts'
import { commission as createFleet, insert as insertFleet, wantsFleet } from './fleet/producer.ts'
import { useStudio } from '../studio.tsx'
import { message } from '../components/ui.tsx'
import { api } from '../storage.ts'
import { type Design, plain, difference, playbooks, fingerprint } from '../tide/design.ts'
import {
  type Line,
  type Message,
  beginReplication,
  revise,
  start,
  restore,
  pause,
  ready,
  gate,
  pending,
  complete,
  resume,
  approve,
  decide,
  briefStatus,
  writeEvent,
  block,
} from './line.ts'
import { replicationSize, mentionsReplication, planOf } from './replication.ts'
import { checkOrder, graph } from './plan.ts'
import { levelLanes, levelRequest, levelStart } from './levels.ts'
import { useQuick } from './quickContext.tsx'
import { useWorkshop, pages } from './context.tsx'
import {
  prompts,
  preferredMode,
  requestFrom,
  question,
  dialogue,
  proposalInput,
  explicitLimits,
  generateLab,
  commissioned,
  labReport,
  intention,
  useClassic,
  priority,
  selection,
  inventRequest,
  letter,
} from './producer.ts'
import { constraints } from './intent.ts'
import {
  airIntent,
  airRevision,
  fixedEdit,
  airLabel,
  airReport,
  family,
  generateAir,
  type AirAsk,
} from './flightLab.ts'
import {
  activeLab,
  installLab,
  shelveLab,
  offersOf,
  labCompare,
  oldWings,
  nextGeneration,
  recalledDraft,
} from './concepts.ts'
import { verified, learn, designs } from './enjoy.ts'
import { currents, briefVoyage, wantsVoyage, voyageText, keepMechanic, reinvention } from '../tide/voyage.ts'
import { withVoyage, withWind } from '../tide/design.ts'
import { remember } from './links.ts'
import { directions, openDirection, rememberOther } from './directions.ts'
import { Pitch, usePitch } from './Pitch.tsx'
import { planPreview, classicSelection } from './previewPlan.ts'
import { wantsDiscussion, firstQuestion, initialIdeas, combined } from './intake.ts'
import { aimFor, aimLabel, suggest } from './experience.ts'
import { askedTest, wantsControl, openTest, testsOf } from './experiments.ts'
import { hypothesis, recordControl, designControl } from './hypothesis.ts'
import { judge, pairReviews } from './enjoy.ts'

const nonce = () => crypto.getRandomValues(new Uint32Array(1))[0]
const presets = ['慢三步，去掉换位', '换一批规则', '哪版更好玩？']
const intro =
  '想让玩家做什么？说一个想法，我来安排玩法、美术和关卡。发出后就开始制作，你可以随时试玩或让我改一处。'
const makeMessage = (text: string, from: Message['from'] = 'producer', to?: Message['to']): Message => ({
  from,
  text,
  at: Date.now(),
  to,
})
function fitMessage(el: HTMLTextAreaElement) {
  if (!el.clientWidth) return
  el.style.height = 'auto'
  el.style.height = Math.min(126, Math.max(56, el.scrollHeight)) + 'px'
}
export function ProducerRail() {
  const w = useWorkshop()
  const quick = useQuick()
  const { list: tools } = useCatalog()
  const {
    p,
    rail,
    drawer,
    composing,
    conversation,
    toggleRail,
    talk,
    advanced,
    fresh,
    live,
    dialog,
    go,
    update,
    insert,
  } = w
  const { settings, toast, boot, workspace, pipeline } = useStudio()
  const modelName = boot.producer && boot.producer !== 'gpt-6.3-astra' ? '在线模型' : 'Astra'
  const [input, change] = useState(conversation.value || '')
  const [extra, append] = useState<Message[]>([])
  const [queue, enqueue] = useState<{ id: string; project: string; text: string }[]>([])
  const [pendingText, progress] = useState('')
  const [briefBook, configure] = useState<Line['book']>()
  const [arrangement, arrange] = useState<Line['layout']>()
  const [sent, rememberText] = useState('')
  const [draftMode, switchMode] = useState(w.defaults?.mode || 'auto')
  const ctrl = useRef<AbortController | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const last = useRef<HTMLDivElement>(null)
  const composingIME = useRef(false)
  const first = useRef(true)
  const freshNow = useRef(w)
  freshNow.current = w
  const fallback = [
    makeMessage(p.q.brief, 'user'),
    makeMessage(
      '我已经把这条需求拆成 ' +
        p.order.rank.length +
        ' 条主线原型，先从' +
        playbooks[p.d.main].name +
        '开始。可以让我再设计一种新规则。',
      'producer',
      'canvas',
    ),
  ]
  const jumpToCreation = () => {
    go('canvas')
    w.openCreation(true)
  }
  const opensDiscovery = (entry: Message) =>
    entry.to === 'canvas' && p.d.voyage && entry.text.includes('「玩法创造」')
  const history: Message[] = composing ? [makeMessage(intro)] : p.dialogue?.length ? p.dialogue : fallback
  const list = history.concat(extra)
  const examples = composing
    ? prompts
    : p.d.voyage && !activeLab(p)
      ? [
          p.order.workflow === 'staged' ? '按 Bench 创造新玩法' : '轮流操舵，双城接力',
          '查看质量 Bench',
          '哪版更好玩？',
        ]
      : p.air
        ? ['把蓄能改成助跑', '换一批连招', '哪版更好玩？']
        : p.lab
          ? presets
          : ['发明一种镜像换位玩法', '我想用脚印点灯', '现在进度如何？']
  const busy = !!pendingText
  const report =
    !composing && !busy && !extra.length && p.events[0]?.time >= (history.at(-1)?.at || 0)
      ? reportProduction(p)
      : undefined
  const [note, takeNote] = useState('')
  const draftText = busy ? sent : input.trim() ? combined(note, input) : note
  const mentioned = composing ? preferredMode(draftText) : undefined
  // A button selection can override a mode in the brief. A newly typed mode takes precedence again.
  const [overridden, overrideMode] = useState<typeof mentioned>()
  const mode = composing ? (mentioned && mentioned !== overridden ? mentioned : draftMode) : p.q.mode
  useEffect(() => {
    overrideMode(undefined)
  }, [mentioned, conversation.i])
  const proposal = usePitch(composing, draftText, conversation.i, settings.model !== 'astra')
  const showComposer = () => {
    const el = box.current
    // A scheduled focus may run after the user has already selected text to replace.
    if (!el || el === document.activeElement) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }
  useEffect(() => () => ctrl.current?.abort(), [])
  useEffect(() => {
    if (conversation.i || !first.current) {
      ctrl.current?.abort()
      progress('')
      change(conversation.value || '')
      arrange(undefined)
      configure(undefined)
      takeNote('')
      append([])
      rememberText('')
      switchMode(w.defaults?.mode || 'auto')
      requestAnimationFrame(showComposer)
    }
    first.current = false
  }, [conversation.i])
  useEffect(() => {
    if (!rail) return
    const target = last.current
    if (target) target.scrollTop = target.scrollHeight
  }, [rail, extra, p.dialogue?.length, busy, composing, report, queue.length, !!p.job])
  useEffect(() => {
    if (drawer) showComposer()
  }, [drawer])
  useEffect(() => {
    const el = box.current
    if (el) fitMessage(el)
  }, [input, rail, drawer])
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let width = el.clientWidth,
      frame = 0
    const observer = new ResizeObserver(() => {
      if (width === el.clientWidth) return
      width = el.clientWidth
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => fitMessage(el))
    })
    observer.observe(el)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [rail, drawer, composing])
  function insertText(t: string) {
    if (composing) w.seeDraft()
    change(t)
    requestAnimationFrame(showComposer)
  }
  function writeIdea() {
    w.seeDraft()
    toggleRail(true)
    requestAnimationFrame(showComposer)
  }
  function applyIdea(value: string) {
    w.seeDraft()
    takeNote('')
    insertText(value)
    if (!rail) writeIdea()
  }
  function keydown(e: React.KeyboardEvent<HTMLElement>) {
    if (drawer && e.key === 'Tab') {
      const els = Array.from(
        e.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), textarea:not([disabled])'),
      ).filter(n => n.offsetWidth > 0)
      if (!els.length) return
      if (e.shiftKey && document.activeElement === els[0]) {
        e.preventDefault()
        els.at(-1)?.focus()
      } else if (!e.shiftKey && document.activeElement === els.at(-1)) {
        e.preventDefault()
        els[0].focus()
      }
    }
  }
  function activeMode(m: typeof mode) {
    if (composing) {
      switchMode(m)
      overrideMode(mentioned)
    } else if (!p.job && m !== p.q.mode) update(x => changeMode(x, m))
  }
  function openParameters() {
    const { lab, other, index: n, brief } = proposal
    const request = planPreview(brief, { ...w.defaults, mode }, lab, n).line?.q || {
      ...w.defaults,
      brief,
      mode,
    }
    advanced({ request, lab, other, n, layout: arrangement, book: briefBook })
  }
  useEffect(() => {
    if (
      !queue.length ||
      busy ||
      (ctrl.current && !ctrl.current.signal.aborted) ||
      composing ||
      p.job ||
      !complete(p) ||
      p.paused ||
      p.issue ||
      pending(p)
    )
      return
    const first = queue[0]
    if (first.project !== p.id || settings.model !== 'local' || p.q.mode !== 'auto') {
      enqueue([])
      toast('项目或模式改变，已取消本页待办。')
      return
    }
    // Queued phrases are limited to local edits. They are never sent to a provider.
    const timer = setTimeout(() => {
      enqueue(q => q.filter(item => item.id !== first.id))
      void send(first.text, true)
    }, 180)
    return () => clearTimeout(timer)
  }, [queue, p, settings.model, busy, composing])
  async function send(text: string, queued = false) {
    const phrase = text.trim()
    if (!phrase || busy || (ctrl.current && !ctrl.current.signal.aborted)) return
    if (composing && !note && wantsDiscussion(phrase)) {
      takeNote(phrase)
      change('')
      append(t => [...t, makeMessage(phrase, 'user'), makeMessage(firstQuestion)])
      rememberText('')
      return
    }
    if (composing && note && /^(?:重来|重新来|从头开始|清空|取消)$/.test(phrase)) {
      takeNote('')
      append([])
      change('')
      return
    }
    const s = composing ? combined(note, phrase) : phrase
    if (s.length > 600) {
      append(t => [...t, makeMessage('合并需求后超过 600 字，请精简一些。')])
      return
    }
    const preview = composing && proposal.brief === s ? proposal.lab : undefined
    const startIndex =
      (preview && settings.model !== 'astra') || (composing && wantsVoyage(s)) ? proposal.index : 0
    const startNew =
      composing ||
      /^(?:重新立项|新建(?:一个|游戏|项目|需求)|创建一款|新做一个|(?:我想|我要|请|帮我|能帮我|我想要|给我)?(?:做|制作|开发|设计)(?:一款|一个新|个新)|(?:我想|我要|请|帮我|能帮我|给我)(?:做|制作|开发)(?:一个|个)(?=[^。]{0,30}(?:游戏|冒险|跑酷|解谜|《)))/.test(
        s,
      )
    if (!queued && (startNew || /做|构建|制作|开发|新建|创建/.test(s)) && wantsFleet(s)) {
      try {
        const project = createFleet(s, undefined, composing ? mode : draftMode)
        workspace(space => insertFleet(space, project))
        change('')
        pipeline(project.id)
      } catch (err) {
        toast(message(err))
      }
      return
    }
    const chosen = selection(s)
    const selected = chosen < 0 ? w.index : chosen
    const selectedSigil = p.lab?.options[selected]
    const offer = offersOf(p)[selected]
    const direction = startNew ? undefined : coreSwitch(p, s)
    const wind = direction ? direction === 'wind' : family(s, !startNew && !!p.air) === 'wind'
    const model = settings.model === 'astra'
    const token = new AbortController()
    ctrl.current = token
    const signal = token.signal
    const wanted = requestedMedia(s)
    if (composing)
      for (const k of Object.keys(quick.prepared) as (keyof typeof quick.prepared)[]) {
        if (!wanted.includes(k) && s.includes(quick.prepared[k]!.trigger)) wanted.push(k)
      }
    async function generateAssets(
      design = p.d,
      activeSignal = signal,
      status: (text: string) => void = progress,
    ) {
      const files: FileAsset[] = []
      for (const k of wanted) {
        const chosen = quick.prepared[k]
        if (composing && chosen && s.includes(chosen.trigger)) {
          files.push(chosen.file)
          continue
        }
        const tool = pickTool(k, s, settings.media, tools)
        status(
          '正在生成' +
            slots[k] +
            ' · ' +
            tool.label +
            '（' +
            (files.length + 1) +
            ' / ' +
            wanted.length +
            '）',
        )
        try {
          files.push(await generateFile(tool, s, activeSignal, design))
        } catch (e) {
          const charged = files.some(f => settings.media?.[f.kind]?.remote) || tool.remote
          throw Error(message(e) + (charged ? ' 请在供应商处核对本次用量，重试会再次发起请求。' : ''))
        }
      }
      return files
    }
    const response = (
      reply: string,
      to?: Message['to'],
      action?: (x: Line) => Line,
      review?: Message['review'],
    ) => {
      if (signal.aborted) return
      if (!action && (composing || w.sample || p.job)) {
        append(t =>
          [
            ...t,
            makeMessage(s, 'user'),
            { ...makeMessage(reply, 'producer', to), ...(review ? { review } : {}) },
          ].slice(-16),
        )
      } else {
        const write = (x: Line) => dialogue(action ? action(x) : x, s, reply, to, Date.now(), review)
        const ok = freshNow.current.update(x =>
          write({
            ...x,
            ...(extra.length ? { dialogue: [...(x.dialogue || fallback), ...extra].slice(-78) } : {}),
          }),
        )
        if (!ok) throw Error('这次修改没有写入，请检查锁定项或当前任务。')
        append([])
      }
      rememberText('')
    }
    if (!queued) change('')
    rememberText(s)
    try {
      if (
        !startNew &&
        !p.job &&
        /调整|改为|设置|设为|改成|指定|锁定|上限|预算/.test(s) &&
        !/[?？]|怎么样|多少|是否|可以吗|能不能/.test(s)
      ) {
        const spec = briefSpec(s)
        if (spec) {
          const book = currentBook(p)
          if (
            (book.original || book.repeat) &&
            ((spec.device && book.spec?.device !== spec.device) ||
              (spec.focusRoom !== undefined && representative(p.d, book).i !== spec.focusRoom))
          ) {
            response(
              '这版已经有实测。更换设备或重点关卡需要重测对应项目，请在「代表性关卡」里确认修改。',
              'canvas',
            )
            return
          }
          const labels = {
            cue: '预警轮廓达标率（%）',
            device: '设备',
            budget: '单件预算（元）',
            rate: '工时单价（元）',
            fps: '最低帧率',
            load: '加载上限（秒）',
            memory: '内存上限（MB）',
            focusRoom: '重点关卡',
          }
          const text = Object.entries(spec)
            .map(
              ([k, n]) =>
                labels[k as keyof typeof labels] +
                ' ' +
                (k === 'focusRoom' ? representative(p.d, { spec }).name : String(n)),
            )
            .join('，')
          response('已更新切片目标。' + text + '。首作和复做使用相同标准。', 'canvas', x =>
            saveBook(x, { ...book, spec: { ...book.spec, ...spec } }),
          )
          return
        }
      }
      if (!startNew && p.d.voyage && creationIntent(s)) {
        const reason = createIssue(p)
        if (reason) response(reason, 'canvas')
        else {
          const count = p.q.mode === 'auto' ? optimizeCount(s) : 1
          const budget =
            count > 1
              ? '我会自动跑至多 ' + count + ' 轮，每轮各生成三代规则。复验退步或连续两轮初筛没有进步就停。'
              : '我会从改一步也换不到另一种奖励的局面入手，试三代新规则。'
          response(
            budget +
              '点击「玩法创造」看同图回放。' +
              (p.q.mode === 'auto' ? '只有通过独立复验的方案才会合入。' : '通过复验后，由你选版。'),
            'canvas',
            x => createMechanic(x, count),
          )
        }
        return
      }
      const insight = !startNew && w.view === 'canvas' && discoveryAnswer(p, s)
      if (insight) {
        response(insight, 'canvas')
        return
      }
      const bench = !startNew && benchIntent(s)
      if (bench) {
        if (!edition(p) || /玩法原型|原型评估|原型\s*Bench/i.test(s)) {
          const draft = prototypeBench(p)
          response(
            p.deliveries.box
              ? '原型 Bench · ' +
                  draft.rows
                    .map(
                      r =>
                        r.code +
                        ' 的白模通路 ' +
                        r.proven.filter(Boolean).length +
                        '/' +
                        r.proven.length +
                        '，' +
                        r.kind +
                        ' ' +
                        r.passed +
                        '/' +
                        r.total,
                    )
                    .join('。') +
                  '。独立试玩 ' +
                  draft.observed +
                  ' 次。点「原型 Bench」可平行试玩。'
              : '待白模完成后，我会比较每种玩法的通路和探索结果。实机合成后可复测六项质量。',
            'canvas',
          )
          return
        }
        if (bench === 'read') {
          const report = qualityBench(p)
          response(
            briefing(report) +
              ' 在实机合成旁点「质量 Bench」看明细，也可以说「运行 Bench」或「按 Bench 进化一轮」。',
            'canvas',
          )
          return
        }
        if (p.job || p.paused || pending(p) || gate(p))
          throw Error('请先完成或确认当前轮次，再运行质量评估。')
        progress('正在核对基准版、脚本回归与复做结果…')
        const canvas = document.createElement('canvas')
        canvas.width = 960
        canvas.height = 540
        const atlas = await fetchArt()
        signal.throwIfAborted()
        qualityBench(p, undefined, undefined, true)
        const { local, warning } = await sampleBrowser(p.d, atlas, canvas, signal, progress)
        if (signal.aborted) return
        const report = qualityBench(p, undefined, local)
        const guide = report.next.axis
        const evolve =
          bench === 'evolve' &&
          !report.intervention &&
          p.order.workflow === 'staged' &&
          !(guide === 'art' && p.locks.includes('signal'))
        const reply =
          briefing(report) +
          ' ' +
          warning +
          (evolve
            ? ' 本轮优先检查' +
              axes[guide] +
              '。' +
              report.next.reason +
              '。' +
              (p.q.mode === 'auto' ? '复验有收益且未触发拦截才会合入。' : '通过复验后等你选版。')
            : report.intervention?.text ||
              (bench === 'evolve' ? ' 本次仅记录，先检查预警锁定项和管线版本。' : ' 已将本机采样单独记录。'))
        response(reply, 'canvas', x => {
          const ready = recordBench(x, report)
          return evolve ? evolveFromBench(ready, report.edition, local, focusOf(report.next)) : ready
        })
        return
      }
      if (!startNew && /正式生产|可以量产|同品质复做|切片验收|复做成本|切片成本|切片通过/.test(s)) {
        response(productionText(p), 'canvas')
        return
      }
      if (
        !startNew &&
        /乐趣假设|原型怎么样|原型验证|核心玩法确认|原型通过|为什么.{0,8}(?:选|保留|主线)/.test(s)
      ) {
        const goal = experienceGoal(p)
        response(
          goal.hypothesis +
            ' ' +
            (p.deliveries.box ? probeText(p) : '等待分支白模。') +
            (p.deliveries.mix ? ' 切片主线为 ' + coreName(p) + '。' + coreReason(p) : ''),
          'canvas',
        )
        return
      }
      const now = w.view === 'fun' ? w.inspection : undefined
      const parallel = w.view === 'parallel' && w.custom ? offersOf(p) : []
      const left = parallel.find(o => o.id === w.custom?.a),
        right = parallel.find(o => o.id === w.custom?.b)
      const current = left && right ? { left: fingerprint(left.d), right: fingerprint(right.d) } : now
      if (!startNew && mentionsReplication(s)) {
        const { pair, l, r, focus } = askedTest(p, s, w.index, current)
        if (!pair || !focus || !l || !r) throw Error('请先准备两版能玩的设计。')
        const existing = planOf(p, pair)
        const target = replicationSize(s)
        const judgment = judge(pairReviews(p, pair))
        const check = judgment.replication
        const name = l.title + ' 和 ' + r.title + '。'
        const planName = '在「乐趣评审 → 分批复验」查看。'
        if (existing) {
          const answer = check
            ? '两批各 ' +
              existing.size +
              ' 份。' +
              (judgment.call === 'a' || judgment.call === 'b'
                ? '两批与合并结果都支持' + (judgment.call === 'a' ? '左版' : '右版') + '。'
                : '暂不选版。' + judgment.reasons[0])
            : existing.groups
              ? '两批的原始答卷还没有全部复核。请导回原始 JSON。'
              : '已锁定两批各 ' + existing.size + ' 份。收齐再判，同一份答卷不能重复使用。'
          response(name + answer + planName, 'fun', undefined, focus)
        } else if (target) {
          if (p.job) throw Error('请先完成或暂停制作。')
          response(
            name +
              '已约定分批复验，每批 ' +
              target +
              ' 份。把同一份双版盲测交给两组不同的人，收齐后一起揭晓。',
            'fun',
            x => beginReplication(x, pair, target),
            focus,
          )
        } else {
          response(
            name +
              '事先约定数量，分两批回收，收齐才看结果。即使总票数领先，也要两批都支持同一版。可以说「开始分批复验，每批 24 份」。' +
              planName,
            'fun',
            undefined,
            focus,
          )
        }
        w.chooseTest(focus)
        return
      }
      const recalled = startNew ? undefined : recalledDraft(p, s)
      if (recalled !== undefined) {
        if (p.job) throw Error('主线正在制作。可以先说「暂停」，再切换实验草稿。')
        if (!recalled) throw Error('历史草案里没有找到这个方向。可以先让我按体验目标设计一套。')
        const next = chosen < 0 ? 0 : chosen
        if (!recalled.options[next]) throw Error('这组没有对应编号，其他草稿仍在历史中。')
        const summary =
          '第 ' +
          recalled.generation +
          ' 轮' +
          ('stats' in recalled ? '星台' : '风环') +
          ' · ' +
          letter(next) +
          ' ' +
          recalled.options[next].name
        response('已载入' + summary + '。主线没动，可以继续试玩或另选一套。', 'lab', x =>
          writeEvent(installLab(x, recalled), ['mix'], '从对话恢复玩法草案', summary),
        )
        go('lab')
        w.pick(next)
        remember(q => {
          if (next) q.set('idea', String(next + 1))
          else q.delete('idea')
        })
        return
      }
      if (!startNew && wantsControl(s)) {
        if (p.job) throw Error('主线正在制作。完成后就能固定关卡，设计一组单项对照。')
        const { pair, l } = askedTest(p, s, w.index, current)
        if (!pair) throw Error('先让设计师发明一套规则，才能做单项实验。')
        const next = designControl(p, pair.a, [fingerprint(pair.b)])
        if (!next) throw Error('当前没有能通过原关卡的单项改动。请换一个方案作为基准。')
        const experiment = { a: pair.a, b: next }
        const review = { left: fingerprint(pair.a), right: fingerprint(next) }
        const idea = hypothesis(experiment, judge(pairReviews(p, experiment)))!
        response(
          '我以「' +
            l.title +
            '」为基准，保留关卡与主线。' +
            idea.change +
            '\n' +
            idea.signal +
            '\n' +
            idea.question,
          'fun',
          x => recordControl(x, experiment),
          review,
        )
        w.chooseTest(review)
        return
      }
      if (
        !startNew &&
        pending(p) &&
        /^(?:请|先|我想)?(?:保留原版|保留当前版|维持原版|放弃候选|采用候选|采纳候选|合入候选)[。！!]*$/.test(
          s,
        )
      ) {
        const approveNew = /采用|采纳|合入/.test(s)
        response(approveNew ? '已按你的选择验收候选。' : '已保留当前版。', 'canvas', x =>
          decide(x, approveNew),
        )
        go('canvas')
        return
      }
      if (
        !startNew &&
        p.job &&
        p.q.mode === 'auto' &&
        !model &&
        !wanted.length &&
        !onlyDraft(s) &&
        !queued &&
        !/^(?:暂停|先停|停止|撤回|继续|回滚|取消|采用|锁定|解锁|保留)/.test(s) &&
        (focusRequest(s) || directPatch(p, s) || direction)
      ) {
        if (queue.length >= 3) throw Error('本页已有三条修改待办，请先等一条完成。')
        enqueue(q => [...q, { id: uid(), project: p.id, text: s }])
        rememberText('')
        return
      }
      const locked = !startNew && lockInstruction(s)
      if (locked) {
        if (p.job) throw Error('请先暂停制作，再更改锁定项。')
        response((locked.lock ? '已锁定' : '已解锁') + labels[locked.key] + '。', 'canvas', x =>
          x.locks.includes(locked.key) === locked.lock ? x : block(x, locked.key),
        )
        return
      }
      if (
        !startNew &&
        /^(?:帮我|请)?(?:采用|使用|应用|确认|换成|合入)(?:刚才的?|这次的?|上次的?)?预览(?:中?的?素材)?[。！!]*$/.test(
          s,
        )
      ) {
        const draft = w.materialDraft
        if (!draft?.files.length)
          throw Error('当前没有待应用的本地素材。可以说「生成 3D 水晶道具，只看预览」。')
        if (p.job || draft.base !== fingerprint(p.d))
          throw Error('制作中或主线已更改。请在内容制作中复核素材后再应用。')
        response(
          '已采用预览的' +
            reportFiles(draft.files) +
            '。' +
            (p.q.mode === 'pro' ? '请执行受影响的节点。' : '正在更新实机。'),
          'canvas',
          x => materialChange(x, draft.files),
        )
        w.stageMaterial()
        for (const key of draft.wanted) quick.store(key)
        quick.close(false)
        go('canvas')
        return
      }
      if (!startNew && wanted.length && onlyDraft(s)) {
        if (p.locks.includes('materials')) throw Error('生成素材已锁定，请先解锁。')
        const remote = wanted.some(k => pickTool(k, s, settings.media, tools).remote)
        // A preview request by itself never starts a metered job.
        const files = remote ? [] : await generateAssets()
        if (signal.aborted || freshNow.current.p.id !== p.id) return
        response(
          remote
            ? '已填入描述。先核对来源，点击「调用模型并预览」才会发起外部请求。'
            : '已在内容制作中预览' + reportFiles(files) + '，主线保持不变。说「采用预览素材」就能应用。',
          'canvas',
        )
        w.stageMaterial({ project: p.id, base: fingerprint(p.d), prompt: s, files, wanted })
        go('canvas')
        return
      }
      if (!startNew && wanted.length) {
        if (p.job) throw Error('制作中，请先暂停或等当前任务完成再替换素材。')
        if (p.locks.includes('materials')) throw Error('生成素材已锁定，请先解锁。')
        const files = await generateAssets()
        if (signal.aborted) return
        const current = freshNow.current.p
        if (current.id !== p.id || current.job || fingerprint(current.d) !== fingerprint(p.d))
          throw Error('制作状态已变化，本次素材没有自动写入。')
        const next = materialChange(current, files)
        const instructions =
          next === current
            ? '素材与当前版本一致。'
            : p.q.mode === 'pro'
              ? '请执行受影响的节点。'
              : '我会重建实机，白模规则不变。'
        response('已生成' + reportFiles(files) + '。' + instructions, 'canvas', x => materialChange(x, files))
        go('canvas')
        return
      }
      const patch = !startNew && directPatch(p, s)
      const focus = !startNew && focusRequest(s)
      if (patch && onlyDraft(s)) {
        response('先试玩这次局部修改。主线已保留。', 'canvas')
        w.play({ d: patch.d, rehearsal: true, title: '修改预览' })
        return
      }
      if (!direction && (patch || focus) && !p.job && !(focus && onlyDraft(s))) {
        if (patch) {
          if (patch.keys.some(k => p.locks.includes(k)))
            throw Error('本次改动包含锁定项。请先解锁或调整需求。')
          response(
            '已将' +
              patch.details +
              '。' +
              (p.q.mode === 'pro'
                ? '你可以单独执行受影响的节点。'
                : '我会重新检查受影响的节点，并保留上个可玩版本。'),
            'canvas',
            x => {
              const next = revise(x, patch.d)
              return x.q.mode === 'pro' ? next : start(next, { limit: 1, pin: focus || undefined })
            },
          )
        } else if (focus) {
          if (!complete(p) || pending(p)) throw Error('请先完成主线和待选版本。')
          response(
            '我会优先检查' + axes[focus] + '，先做分支，再重跑白模和两组脚本。只有验证出收益才会建议合入。',
            'canvas',
            x => start(x, { kind: 'study', pin: focus, limit: optimizeCount(s) }),
          )
        }
        go('canvas')
        return
      }
      const target = !startNew && levelRequest(s)
      if (target) {
        const lanes = levelLanes(p, w.d)
        const index = target.index ?? (lanes[0].verb ? (w.level.classic ?? 0) : w.index)
        const lane = lanes[index]
        if (!lane) throw Error('这组没有对应编号，当前有 ' + lanes.length + ' 套玩法。')
        const segment = target.segment ?? w.level.segment ?? 1
        const ready = target.white ? w.done.map : w.done.build
        if (!ready) {
          response(
            target.white
              ? '主线关卡还在等待编排，完成后可以逐套试跑。'
              : '实机尚未合成。先验收主线白模，再装配角色与声音。',
            'canvas',
          )
          return
        }
        if (drawer) toggleRail(false)
        if (!lane.verb && !target.main) w.pick(index)
        w.setLevel({ segment, preview: !target.main, classic: lane.verb ? index : undefined })
        if (target.play)
          w.play(
            target.main
              ? { d: w.d, white: target.white, rehearsal: target.white }
              : levelStart(lane, segment, target.white),
          )
        else w.inspect(target.white ? (target.main ? 'map' : 'box') : 'build')
        return
      }
      const answer =
        startNew && !/^(?:你好|你是|你能|支持|如何开始|帮助|能做)/.test(s)
          ? undefined
          : question(p, s, w.index, current)
      if (!startNew && openTest(s)) {
        const { l, r, focus } = askedTest(p, s, w.index, current)
        if (!focus || !l || !r) throw Error('还需要两个不同的版本才能盲测。')
        response(
          '我选好了「' +
            l.title +
            '」和「' +
            r.title +
            '」。可以在乐趣评审里开始本机盲测，或导出给其他人离线试玩。',
          'fun',
          undefined,
          focus,
        )
        w.chooseTest(focus)
        return
      }
      if (answer && (!startNew || /^(?:你好|你是|你能|支持|如何开始|帮助|能做)/.test(s))) {
        response(answer.reply, answer.to, undefined, answer.review)
        return
      }
      if (!startNew && /^(暂停|停止|先停)/.test(s) && p.job) {
        response('制作已暂停，之前完成的节点会保留。', 'canvas', x => pause(x, live))
        return
      }
      if (!startNew && /^(去|打开|快进到|看|进入|开始)?(平行|并行|对比|比较)/.test(s)) {
        const positions = [...s.matchAll(/([ABC])/gi)].map(t => 'ABC'.indexOf(t[1].toUpperCase()))
        const pairing = labCompare(p, positions[0] ?? w.index, positions[1])
        if (pairing) {
          response('我把两套规则放进相同主线。可以分别接管，观察哪一步开始出现不同结果。', 'parallel')
          w.compare(pairing)
        } else go('parallel')
        return
      }
      if (
        !startNew &&
        /^(?:试试|试玩|我想玩|玩一下|开始玩|让我玩|开玩|看一下|打开实验室|打开玩法)/.test(s) &&
        s.length < 20
      ) {
        if (/实机|游戏|主线/.test(s)) {
          if (drawer) toggleRail(false)
          w.play(offer && chosen >= 0 ? { d: offer.d } : {})
          return
        }
        if (chosen >= 0 && !offer) throw Error('这组没有对应编号，可以换一批方案。')
        go('lab')
        w.pick(selected)
        return
      }
      if (
        !startNew &&
        /^(?:打开|查看|看下|去)?(?:制作人)?(立项|策划|需求文档|计划|任务分派|设置|导出|项目列表)/.test(s)
      ) {
        dialog(
          /设置/.test(s)
            ? 'settings'
            : /列表/.test(s)
              ? 'projects'
              : /任务/.test(s)
                ? 'tasks'
                : /导出/.test(s)
                  ? 'export'
                  : 'order',
        )
        return
      }
      if (!startNew && p.job)
        throw Error('这条主线正在制作。可以先独立试玩当前方案，或说「暂停」再修改规则。')
      const nextMode = preferredMode(s)
      if (
        !startNew &&
        /^(?:切换到?|改成|换成|使用|开启|用)?(?:全自动|专业模式|导演模式|自动模式)[。！!\s]*$/.test(s) &&
        nextMode
      ) {
        response('已切换到' + modes[nextMode] + '。', 'canvas', x => changeMode(x, nextMode))
        return
      }
      if (!startNew && /^(继续(制作|执行|吧)?|恢复制作|运行下一步|通过检查|批准|下一步)[。！!\s]*$/.test(s)) {
        if (pending(p)) {
          response('这一轮有待确认的候选，先比较实际变化。', 'rsi')
          return
        }
        response('已继续，画布会同步更新。', 'canvas', x =>
          x.paused ? resume(x) : gate(x) ? approve(x) : start(x, { limit: 1 }),
        )
        go('canvas')
        return
      }
      if (
        !startNew &&
        /^(?:(?:再|继续|运行|开始|自动|帮我|让它|请)\s*)*(?:进化|优化(?:[一二两三四五六1-6]\s*轮)?[。！!\s]*$|优化[一二两三四五六1-6]\s*轮|复验|RSI)/i.test(
          s,
        )
      ) {
        if (!complete(p) || pending(p)) throw Error('请先完成实机制作和待选版本，再运行进化。')
        const count = optimizeCount(s)
        response('我会比较同一组场景，再用未参与筛选的场景复验。没有稳定收益就保留原版。', 'rsi', x =>
          start(x, { kind: 'study', pin: priority(s), limit: count }),
        )
        go(p.q.mode === 'auto' ? 'canvas' : 'rsi')
        return
      }
      const old = s.match(/(?:回到|恢复|回滚到?)\s*(?:版本\s*)?[vV]?\s*([0-9]+)/)
      if (!startNew && old) {
        const no = Number(old[1])
        response('我会复验 ' + ver(no) + ' 的通路，将它保存为新版本。', 'versions', x => restore(x, no))
        go('versions')
        return
      }
      if (!startNew && /^(锁定|解锁|解除锁定)(星台|原创规则|玩法规则|新规则|风环|空中动作|动作)/.test(s)) {
        const lock = s.startsWith('锁定')
        const key = /风环|动作/.test(s)
          ? 'wind'
          : /星台/.test(s)
            ? 'sigil'
            : p.d.voyage
              ? 'voyage'
              : p.d.wind
                ? 'wind'
                : 'sigil'
        const label = key === 'voyage' ? '双航规则' : key === 'wind' ? '空中动作' : '星台'
        response(
          lock ? '已锁定主线' + label + '。仍可探索新规则，自动进化会避开它。' : '已解锁' + label + '。',
          'lab',
          x => (x.locks.includes(key) === lock ? x : block(x, key)),
        )
        return
      }
      const apply = (d: Design, reply: string) => {
        if (!difference(p.d, d).length) {
          response('主线已采用这套规则。', 'lab')
          return
        }
        if (difference(p.d, d).some(z => p.locks.includes(z.key)))
          throw Error('这项主线规则已锁定，请先解锁。')
        response(reply + ' 旧版本仍可恢复。', 'canvas', x => {
          const next = revise(d.voyage ? shelveLab(x) : x, d)
          return next.q.mode === 'pro' ? next : start(next)
        })
        go('canvas')
      }
      if (!startNew && /(?:取消|移除|去掉|不要|不用)(?:双船|双航|双轨|双舟)/.test(s) && p.d.voyage) {
        apply(plain(p.d), '已撤下双航，保留当前动作主线。')
        return
      }
      if (!startNew && keepMechanic(s)) {
        response('已保留玩法。要让后续自动优化也遵守这项要求，可以说「锁定玩法规则」。', 'canvas')
        return
      }
      if (
        !startNew &&
        reinvention(s) &&
        !direction &&
        /怎么|如何|能否|能不能|为什么|可不可以|吗|[?？]/.test(s)
      ) {
        response(
          '可以保留剧情和素材，改用双船航行、风环动作或星台解谜。说「换个核心玩法」让我挑，或直接指定想试的规则。',
          'lab',
        )
        return
      }
      if (direction === 'voyage') {
        const v = briefVoyage(s + ' · ' + p.versions.length)
        if (onlyDraft(s)) {
          response('我会预演「' + currents[v.motion] + '」，主线保持不变。', 'canvas')
          w.play({ d: withVoyage(p.d, v), rehearsal: true, title: currents[v.motion] })
          return
        }
        apply(
          withVoyage(p.d, v),
          '我把主线换成「' + currents[v.motion] + '」。' + voyageText(v) + '。航线选择将影响下一段资源。',
        )
        w.pick(0)
        return
      }
      if (!startNew && useClassic(s) && (!wind || !/(风环|动作|空中|跳跃|滑翔|跑酷)/.test(s))) {
        apply(plain(p.d), '已从主线移除原创关卡，实验方案仍然保留。')
        return
      }
      if (
        !startNew &&
        /采用|采纳|接入|合入|选用|选[\sABC一二三123]|\b[ABC]\s*版.*主线/i.test(s) &&
        !/(不要|先别|不想|暂不|不采用)/.test(s) &&
        !/(?:换位|延时|跟随|镜像)/.test(s)
      ) {
        if (!offer) throw Error('当前没有这个方案。可以说「发明三套新规则」。')
        apply(offer.d, '已选 ' + letter(selected) + '，按这套规则重建。')
        return
      }
      const limit = explicitLimits(s)
      if (limit) throw Error(limit)
      if (!startNew && !direction && !inventRequest(s) && !model)
        throw Error(
          '我还没有把这句理解成可执行的改动。可以描述一个操作、触发时机和结果，例如「移动后切换相邻两格的明暗」。',
        )
      if (!startNew && chosen >= 0 && !offer) throw Error('找不到要修改的玩法编号，请选画布上已有的方案。')
      const { q, order: initialOrder } = classicSelection(
        startNew
          ? requestFrom(s, w.defaults, composing ? mode : nextMode || draftMode)
          : { ...p.q, brief: s },
        composing && proposal.brief === s && !preview ? proposal.index : 0,
      )
      const previous = startNew ? undefined : p.air
      const draftSeed = composing ? proposal.seed : nonce()
      const a = wind
        ? undefined
        : proposalInput(s, draftSeed, startNew ? undefined : p, startNew ? undefined : selectedSigil)
      const airAim = aimFor(s, previous?.aim)
      const parent = previous?.options[selected] || (!startNew ? p.d.wind : undefined)
      if (wind && parent && !airAim.length && /更好玩|自动探索|再好玩|自主进化|找个问题/.test(s))
        airAim.push(suggest(parent))
      const air: AirAsk | undefined = wind
        ? {
            aim: airAim,
            brief: s,
            seed: draftSeed,
            generation: nextGeneration(startNew ? undefined : p),
            intent: airRevision(s, previous?.intent, parent),
            parent,
            exclude: startNew ? undefined : oldWings(p),
            same: fixedEdit(s),
          }
        : undefined
      const classic = startNew && (wantsVoyage(s) || (useClassic(s) && !wind))
      let order = initialOrder
      progress(model ? '正在请求' + modelName + '立项' : '正在拆解目标与行动')
      if (model && (startNew || !fixedEdit(s))) {
        const data = await api(
          'produce',
          'POST',
          {
            request: uid(),
            task: {
              kind: 'tide',
              q,
              ...(classic
                ? {}
                : air
                  ? { air: { intent: air.intent, current: air.parent?.law } }
                  : a
                    ? { invent: { intent: a.intent, current: a.prior?.logic } }
                    : {}),
            },
            budget: settings.budget,
          },
          signal,
          settings.token ? { 'X-Playfold-Key': settings.token } : undefined,
        )
        if (signal.aborted) return
        checkOrder(data.order, q)
        order = data.order
        if (a) a.external = data.programs
        if (air) air.external = data.laws
      }
      if (signal.aborted) return
      progress('正在验证三段通路')
      const both =
        startNew && !model && !classic
          ? preview
            ? { lab: preview, alternative: proposal.other }
            : openDirection(s)
              ? await directions(s, draftSeed, signal)
              : undefined
          : undefined
      const lab = classic
        ? undefined
        : both
          ? both.lab
          : air
            ? await generateAir(air, signal, n => progress('已推演 ' + n + ' 套动作'))
            : await generateLab(a!, startNew ? undefined : p, signal, n =>
                progress('已比较 ' + n + ' 套规则'),
              )
      if (!startNew && lab && 'passed' in lab && verified(p).length >= 24) {
        const prediction = learn(verified(p), designs(p))
        if (prediction.active)
          lab.options.sort(
            (x, y) =>
              (prediction.estimate(p.d, withWind(p.d, y)) ?? 0.5) -
              (prediction.estimate(p.d, withWind(p.d, x)) ?? 0.5),
          )
      }
      if (signal.aborted) return
      if (startNew) {
        if (!rail && !drawer) toggleRail(true)
        let project = rememberOther(commissioned(q, lab, order, undefined, Date.now(), startIndex), both)
        if (composing && note && extra.length && project.dialogue) {
          project = {
            ...project,
            dialogue: [...extra.slice(-12), { ...project.dialogue[0], text: phrase }, project.dialogue[1]],
          }
        }
        project = applyPlan(project, composing ? briefBook : undefined)
        if (composing && arrangement) project = { ...project, layout: arrangement }
        if (wanted.length) project = queueMedia(project, wanted, generateAssets)
        insert(project)
        return
      }
      if (!lab) return
      if (
        (freshNow.current.p.d !== p.d && JSON.stringify(freshNow.current.p.d) !== JSON.stringify(p.d)) ||
        freshNow.current.p.job
      )
        throw Error('主线在本次推演期间有更新。请基于新版本再试。')
      const automatic = p.q.mode === 'auto' && !onlyDraft(s)
      if (automatic) {
        const candidate = offersOf(installLab(p, lab))[0]?.d
        if (!candidate) throw Error('本次没有可行的主线方案。')
        if (difference(p.d, candidate).some(a => p.locks.includes(a.key)))
          throw Error('请先解锁对应的原创规则。')
        const reply =
          (direction
            ? '这次把核心操作改成' +
              (direction === 'wind' ? '实时穿环与空中连招' : '逐步解谜与灯格联动') +
              '。'
            : '') +
          '已从 ' +
          lab.options.length +
          ' 条可行规则中选出「' +
          lab.options[0].name +
          '」。我会把它接入主线，重做白模并复验。旧版本可恢复。'
        response(reply, 'canvas', x => start(revise(installLab(x, lab), candidate)))
        w.pick(0)
        go('canvas')
        return
      }
      const label = 'stats' in lab ? intention(lab.intent) : airLabel(lab.intent)
      const desc = 'stats' in lab ? labReport(lab) : airReport(lab)
      response(
        desc + (model && lab.source === 'local' ? '\n模型规则未入选，这批来自本地搜索。' : ''),
        'lab',
        x =>
          writeEvent(
            installLab(x, lab),
            ['mix'],
            '新一轮规则实验',
            label + ' · ' + lab.options.length + ' 套入选',
          ),
      )
      go('lab')
      w.pick(0)
      remember(q => q.delete('idea'))
    } catch (e) {
      if (!signal.aborted) {
        append(t => [...t, makeMessage(s, 'user'), makeMessage(message(e))].slice(-12))
        rememberText(phrase)
      }
    } finally {
      if (!signal.aborted) {
        progress('')
        ctrl.current = null
      }
    }
  }
  const source = activeLab(p)?.source
  const lastSource =
    source === 'astra'
      ? 'Astra 规则'
      : source === 'joint'
        ? '联合提案'
        : source === 'manual'
          ? '手动改写'
          : '本地搜索'
  const formTitle = 'AI 制作人'
  const intent = input.trim() ? constraints(input, composing ? undefined : p.lab?.intent) : undefined
  const requestHint =
    input.trim() && family(input, !composing && !!p.air) === 'wind'
      ? airLabel(airIntent(input, composing ? undefined : p.air?.intent))
      : intent && intention(intent) !== '自主探索'
        ? intention(intent)
        : ''
  const requested = requestedMedia(draftText)
  const prepared = (k: FileAsset['kind']) =>
    composing && quick.prepared[k] && draftText.includes(quick.prepared[k].trigger)
  const external = requested.filter(k => !prepared(k) && settings.media?.[k]?.remote)
  const hint =
    external.length && !composing && onlyDraft(draftText)
      ? '仅填入描述，确认后才会请求外部服务'
      : external.length
        ? '发送完整需求至 ' + external.map(k => settings.media![k]!.label).join('、') + '，可能计费'
        : requested.length
          ? requested
              .map(k =>
                prepared(k) ? slots[k] + '已就绪' : pickTool(k, draftText, settings.media, tools).label,
              )
              .join(' / ')
          : [requestHint, aimLabel(aimFor(input))].filter(Boolean).join(' · ')
  const tasks = graph(p.order)
  const next = gate(p) || ready(p)[0]?.id
  return (
    <>
      <aside
        className="pf-rail"
        hidden={!rail}
        role={drawer ? 'dialog' : 'complementary'}
        aria-label="制作人对话"
        aria-modal={drawer || undefined}
        onKeyDown={keydown}
      >
        <div className="pr-title">
          <div className="pr-badge">
            <Workflow />
          </div>
          <strong>{formTitle}</strong>
          <div className="pr-buttons">
            {!composing && (
              <button aria-label="另起需求" title="另起需求" onClick={() => fresh()}>
                <MessageCirclePlus />
              </button>
            )}
            <button aria-label="收起对话" title="收起对话" onClick={() => toggleRail(false)}>
              <PanelLeftClose />
            </button>
          </div>
        </div>
        <div className="pr-log" ref={last} aria-live="polite">
          {composing && !w.sample && (
            <button className="pr-small" onClick={() => talk()}>
              ← 返回「{p.q.title}」对话
            </button>
          )}
          {list.map((entry, i) => (
            <div className={'pr-message is-' + entry.from} key={i}>
              {entry.from === 'producer' && <b>制作人{sampleLabel(w.sample, i, composing)}</b>}
              <p>{entry.text}</p>
              {entry.to && (
                <button
                  className="pr-jump"
                  onClick={() => {
                    if (entry.review) {
                      const keys = new Set(testsOf(p).map(x => x.key))
                      if (!keys.has(entry.review.left) || !keys.has(entry.review.right)) {
                        toast('对话中的旧方案已更换，请重新指定要比较的版本。')
                        return
                      }
                      w.chooseTest(entry.review)
                    } else if (opensDiscovery(entry)) jumpToCreation()
                    else go(entry.to!)
                  }}
                >
                  {opensDiscovery(entry) ? '查看玩法创造' : pages[entry.to]} <ArrowRight />
                </button>
              )}
            </div>
          ))}
          {report && (
            <div className="pr-message is-producer pr-done">
              <b>制作人 · {pending(p) ? '等待选版' : '制作回报'}</b>
              <p>{report}</p>
              {p.rounds[0]?.discovery && p.d.voyage && (
                <button className="pr-jump" onClick={jumpToCreation}>
                  查看本轮对照 <ArrowRight />
                </button>
              )}
            </div>
          )}
          {!composing && queue.length > 0 && (
            <section className="pr-queued" aria-label="本页修改待办">
              <small>当前版完成后按顺序处理 · 仅本页保留</small>
              {queue.map(item => (
                <div key={item.id}>
                  <span>{item.text}</span>
                  <button onClick={() => enqueue(q => q.filter(t => t.id !== item.id))}>取消</button>
                </div>
              ))}
            </section>
          )}
          {busy && (
            <>
              <div className="pr-message is-user">
                <p>{sent}</p>
              </div>
              <p className="pr-progress">
                <LoaderCircle className="spin" />
                {pendingText}
              </p>
            </>
          )}
          {sent && !busy && (
            <button className="pr-jump" onClick={() => insertText(sent)}>
              修改这条需求 <ArrowRight />
            </button>
          )}
          {!composing && !busy && (w.actionable || p.issue) && (
            <button className="pr-task" onClick={() => dialog('tasks')}>
              {p.job ? <LoaderCircle className="spin" /> : complete(p) ? <Check /> : <Workflow />}
              <span>
                {live?.status || briefStatus(p)}
                <small>
                  {Object.keys(w.done).length} / {tasks.length} 个节点　{p.versions.length} 个版本
                  {next && !p.job ? ' · ' + tasks.find(t => t.id === next)?.name : ''}
                </small>
              </span>
              <ArrowRight />
            </button>
          )}
          {composing && !busy && (
            <div className="pr-demos">
              <b>{note ? '选择方向，或直接告诉我' : '从一句话开始'}</b>
              {(note ? initialIdeas : prompts).map((s, i) => (
                <button key={i} onClick={() => insertText(s)}>
                  {s}
                  <ArrowRight />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="pr-bottom">
          {drawer && composing && (
            <button className="pr-jump" onClick={() => toggleRail(false)}>
              查看制作管线{proposal.lab ? ' · ' + proposal.lab.options.length + ' 套玩法' : ''} <ArrowRight />
            </button>
          )}
          {composing ? (
            <div className="pr-modes" role="group" aria-label="新项目模式">
              {(['auto', 'director', 'pro'] as const).map(k => (
                <button key={k} disabled={busy} aria-pressed={k === mode} onClick={() => activeMode(k)}>
                  {modes[k].replace('模式', '')}
                </button>
              ))}
            </div>
          ) : (
            <div className="pr-short">
              {examples.map(t => (
                <button key={t} disabled={busy} onClick={() => insertText(t)}>
                  {t}
                </button>
              ))}
            </div>
          )}
          <form
            className="pr-editor"
            onSubmit={e => {
              e.preventDefault()
              void send(input)
            }}
          >
            <textarea
              ref={box}
              aria-label={composing ? '描述游戏需求' : '与制作人对话'}
              placeholder={composing ? (note ? '继续说你的想法…' : '描述你想做的游戏…') : '告诉我你想改什么…'}
              value={input}
              maxLength={600}
              rows={2}
              disabled={busy}
              onCompositionStart={() => {
                composingIME.current = true
              }}
              onCompositionEnd={() => {
                composingIME.current = false
              }}
              onChange={e => {
                if (composing && w.draftFocus) w.seeDraft()
                change(e.target.value)
              }}
              onKeyDown={e => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  !composingIME.current &&
                  e.nativeEvent.keyCode !== 229
                ) {
                  e.preventDefault()
                  void send(input)
                }
              }}
            />
            {hint && <small className="pr-hint">{hint}</small>}
            <div className="pr-tools">
              <button type="button" className="pr-config" title="制作设置" onClick={() => dialog('settings')}>
                {settings.model === 'astra'
                  ? modelName + ' · 立项'
                  : composing
                    ? '本地制作人'
                    : p.d.voyage
                      ? '双船航线'
                      : lastSource}
              </button>
              {busy ? (
                <button
                  type="button"
                  className="pr-send"
                  aria-label="停止本次生成"
                  onClick={() => {
                    ctrl.current?.abort()
                    change(sent)
                    progress('')
                    rememberText('')
                  }}
                >
                  <Square />
                </button>
              ) : (
                <button
                  className="pr-send"
                  aria-label={composing ? '发送并立项' : '发送给制作人'}
                  disabled={!input.trim()}
                  type="submit"
                >
                  <ArrowUp />
                </button>
              )}
            </div>
          </form>
          {composing ? (
            <button className="pr-advanced" disabled={busy || proposal.waiting} onClick={openParameters}>
              <SlidersHorizontal />
              {mode === 'auto' ? '更多制作设置' : '按参数创建'}
            </button>
          ) : (
            <small className="pr-foot">Enter 发送　Shift + Enter 换行</small>
          )}
        </div>
      </aside>
      {composing && (
        <Pitch
          key={conversation.i}
          test={proposal}
          book={briefBook}
          configure={configure}
          arrangement={arrangement}
          arrange={arrange}
          progress={pendingText}
          mode={mode}
          busy={busy}
          write={writeIdea}
          submit={() => void send(input)}
          apply={applyIdea}
          model={settings.model === 'astra'}
        />
      )}
    </>
  )
}
const sampleLabel = (sample: boolean, i: number, draft: boolean) =>
  sample && i === 1 && !draft ? ' · 示例' : ''
