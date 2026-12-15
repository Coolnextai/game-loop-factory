import { applyPlan } from './production.ts'
import { wantsVoyage } from '../tide/voyage.ts'
import { directions, openDirection, type Directions } from './directions.ts'
import { wantsDiscussion, firstQuestion } from './intake.ts'
import { useEffect, useState, useMemo } from 'react'
import { message } from '../components/ui.tsx'
import { QuickEditor } from './QuickEditor.tsx'
import { Workshop, useWorkshop } from './context.tsx'
import { type Request, type Node } from './plan.ts'
import type { Lab } from './synthesize.ts'
import { type AirLab, generateAir, airIntent, family } from './flightLab.ts'
import { type Line } from './line.ts'
import { explicitLimits, generateLab, requestFrom, proposalInput, useClassic, letter } from './producer.ts'
import { type Trait, challenges } from './experience.ts'
import { type LevelFocus } from './levels.ts'
import lesson from './lesson.json' with { type: 'json' }
import { planPreview } from './previewPlan.ts'
import { ProductionMap, type PlanningProps } from './ProductionMap.tsx'
import { PlanInspector } from './PlanInspector.tsx'
import './productionMap.css'
const reference = { q: { brief: lesson.brief }, air: lesson as unknown as AirLab }
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]
type Ready = {
  classic?: boolean
  brief: string
  both?: Directions
  lab?: Lab | AirLab
  issue?: string
  seed: number
}
export function usePitch(enabled: boolean, text: string, epoch: number, local = true) {
  const [seed, renew] = useState(randomSeed)
  const [ready, show] = useState<Ready>()
  const [index, select] = useState(0)
  const [side, setSide] = useState(false)
  const [latest, progress] = useState<{ brief: string; seed: number; text: string }>()
  const brief = text.trim()
  const relevant = enabled && !!brief && brief.length >= 2
  useEffect(() => {
    renew(randomSeed())
    show(undefined)
    select(0)
  }, [epoch])
  useEffect(() => {
    if (!relevant) {
      show(undefined)
      select(0)
      return
    }
    const controller = new AbortController()
    const signal = controller.signal
    const notify = (family: 'stars' | 'wind', checked: number) => {
      if (!signal.aborted)
        progress({
          brief,
          seed,
          text:
            (family === 'stars' ? '星台解谜' : '风环动作') +
            (checked ? ' · 已推演 ' + checked + ' 套' : ' · 编排关卡'),
        })
    }
    const preview = async () => {
      try {
        if (brief === reference.q.brief && seed === reference.air!.seed) {
          show({ brief, seed, lab: reference.air })
          return
        }
        if (brief.length > 600) throw Error('对话合并后超过 600 字，请精简一些。')
        if (brief.length < 3) throw Error('再描述一点，我就能做出第一版可玩的草稿。')
        const limit = explicitLimits(brief)
        if (limit) throw Error(limit)
        if (wantsDiscussion(brief)) throw Error(firstQuestion)
        const wind = family(brief) === 'wind'
        if (wantsVoyage(brief) || (useClassic(brief) && !wind)) {
          show({ brief, seed, classic: true })
          return
        }
        requestFrom(brief)
        if (local && openDirection(brief)) {
          const both = await directions(brief, seed, signal, notify)
          if (!signal.aborted) {
            show({ brief, lab: both.lab, both, seed })
            select(0)
            setSide(false)
          }
          return
        }
        const lab = wind
          ? await generateAir({ intent: airIntent(brief), brief, seed, generation: 1 }, signal, n =>
              notify('wind', n),
            )
          : await generateLab(proposalInput(brief, seed), undefined, signal, n => notify('stars', n))
        if (signal.aborted) return
        show({ brief, lab, seed })
        select(0)
      } catch (e) {
        if (!signal.aborted) show({ brief, issue: message(e), seed })
      }
    }
    const delay = setTimeout(() => void preview(), 410)
    return () => {
      clearTimeout(delay)
      controller.abort()
    }
  }, [brief, seed, relevant, local])
  const synced = ready?.brief === brief && ready?.seed === seed
  const alt = synced && local ? ready?.both?.alternative : undefined
  const lab = synced ? (side && alt) || ready?.lab : undefined
  const other = alt && lab ? (side ? ready?.lab : alt) : undefined
  const changeSide = (v: boolean) => {
    if (side !== v) {
      setSide(v)
      select(0)
    }
  }
  const example = () => {
    setSide(false)
    renew(reference.air!.seed)
    show({ brief: reference.q.brief, seed: reference.air!.seed, lab: reference.air })
  }
  return {
    brief,
    seed,
    other,
    side,
    changeSide,
    ready: synced ? ready : undefined,
    lab,
    waiting: !!(relevant && !synced),
    progress: !synced && latest?.brief === brief && latest?.seed === seed ? latest.text : '',
    index: lab
      ? Math.min(index, lab.options.length - 1)
      : !relevant || wantsVoyage(brief)
        ? Math.min(index, 2)
        : synced && ready?.classic
          ? Math.min(index, 3)
          : 0,
    select,
    example,
    refresh: () => renew(randomSeed()),
  }
}
export type Draft = ReturnType<typeof usePitch>
export function Pitch({
  test,
  busy,
  mode,
  model,
  write,
  submit,
  apply,
  progress,
  arrange,
  arrangement,
  book,
  configure,
}: {
  test: Draft
  busy: boolean
  mode: Request['mode']
  model: boolean
  write: () => void
  submit: () => void
  apply: (v: string) => void
  progress: string
  arrange: (layout: Line['layout']) => void
  arrangement: Line['layout']
  book?: Line['book']
  configure: (book: Line['book']) => void
}) {
  const w = useWorkshop()
  const [level, setLevel] = useState<LevelFocus>({})
  const blank = !test.brief
  const n = test.index
  const lab = blank ? reference.air : test.lab
  const brief = blank ? reference.q.brief : test.brief
  useEffect(() => setLevel({}), [brief, test.seed, test.side])
  const {
    line: planned,
    issue: bad,
    classic,
  } = useMemo(() => planPreview(brief, { ...w.defaults, mode }, lab, n), [brief, mode, lab, n, w.defaults])
  const line = useMemo(() => (planned ? applyPlan(planned, book) : undefined), [planned, book])
  const issue = test.ready?.issue || bad
  const working = busy || (!issue && !classic && test.waiting)
  const useDemo = () => {
    test.example()
    apply(reference.q.brief)
  }
  const primary = blank ? useDemo : !line || issue ? write : submit
  const label = blank
    ? '用这个想法'
    : issue
      ? '补充需求'
      : model
        ? '发送给 Astra'
        : line?.d.voyage
          ? '用 ' + letter(n) + ' 立项'
          : classic
            ? n
              ? '用 ' + letter(n) + ' 立项'
              : '立项制作'
            : '用 ' + letter(n) + ' 立项'
  const explore = {
    aim: lab?.aim,
    busy: working,
    run: (k: Trait) => apply(brief.replace(/。?换目标。.*$/, '') + '。换目标。' + challenges[k]),
    draft: {
      submit: primary,
      write,
      label,
      tab: w.draftFocus?.kind === 'fun' ? ('aim' as const) : ('rule' as const),
    },
  }
  const open = (node: Node) => (line ? w.seeDraft({ kind: 'tasks', node }) : write())
  const preview = (white = false) => {
    if (line) w.play({ title: line.q.title + ' · 制作预演', d: line.d, white })
  }
  const props: PlanningProps = {
    test,
    blank,
    line,
    issue,
    brief,
    classic: !!classic,
    lab,
    n,
    explore,
    primary,
    label,
    working,
    model,
    write,
    open,
    preview,
    arrange,
    arrangement,
    configure,
    progress: progress || (!issue && test.waiting ? test.progress || '正在拆解需求' : ''),
  }
  const look = {
    ...w,
    ...(line ? { p: line, d: line.d } : {}),
    done: {},
    level,
    setLevel,
    index: n,
    pick: test.select,
    live: undefined,
    review: false,
    bookmark: undefined,
    inspect: open,
    update: () => false,
    stage: () => false,
    go: (page: typeof w.view, node?: Node) => {
      if (page === 'assets' || page === 'mechanics') open(node || (page === 'assets' ? 'visual' : 'mix'))
      else if (page === 'parallel' || page === 'lab' || page === 'fun') w.seeDraft({ kind: page })
      else if (page === 'rsi') open('rsi')
      else w.seeDraft()
    },
  }
  return (
    <Workshop.Provider value={look}>
      <div
        className="pf-area iv-pitch pm-workspace"
        inert={w.drawer}
        data-state={working ? 'pending' : issue ? 'ask' : blank ? 'example' : classic ? 'classic' : 'ready'}
      >
        <div className="pm-maplayer" inert={!!w.draftFocus} aria-hidden={w.draftFocus ? true : undefined}>
          <ProductionMap {...props} />
        </div>
        {!w.draftFocus && line && (
          <div className="qe-floating">
            <QuickEditor
              planned={(note, previous) => {
                const text =
                  previous && brief.includes(previous)
                    ? brief.replace(previous, () => note)
                    : brief.replace(/[。！？!?\s]+$/u, '') + '。' + note
                if (text.length > 600) return '加入后超过 600 字，请精简需求或修改描述。'
                apply(text)
              }}
            />
          </div>
        )}
        {w.draftFocus && <PlanInspector {...props} focus={w.draftFocus} />}
      </div>
    </Workshop.Provider>
  )
}
