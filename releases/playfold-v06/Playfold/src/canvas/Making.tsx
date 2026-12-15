import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  SkipBack,
  SkipForward,
  Pause,
  Play,
  RotateCcw,
  GitBranch,
  ArrowLeft,
  Clapperboard,
  List,
} from 'lucide-react'
import { Board } from './Board.tsx'
import { Btn, IconBtn } from '../components/ui.tsx'
import { useStudio } from '../studio.tsx'
import { LineContext, useLine } from './context.tsx'
import {
  checkpoints,
  bookAt,
  branchAt,
  begin,
  team,
  ver,
  nodeTitle,
  modes,
  type Layout,
  type NodeId,
} from './flow.ts'
import { diffText } from '../bell/review.ts'
import './making.css'

// A scrubber for actual handoffs. No writes to the source project's canvas, even when rearranging nodes.
export function Making({
  at,
  frozen,
  render,
}: {
  at?: number
  frozen: boolean
  render: (id: NodeId) => ReactNode
}) {
  const ctx = useLine()
  const { b, dialog, goto, insert } = ctx
  const { toast } = useStudio()
  const history = checkpoints(b)
  const [frame, seek] = useState(at ?? 0)
  const [running, roll] = useState(
    at === undefined && !matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [positions, move] = useState<Layout>({}),
    [compact, shift] = useState<Layout>({})
  const viewport = useRef<HTMLDivElement>(null)
  const end = history.length - 1,
    index = Math.min(end, frame)
  const e = history[index]
  const last = index === end
  useEffect(() => {
    if (!running || frozen || !e) return
    if (last) {
      roll(false)
      return
    }
    const id = window.setTimeout(
      () => seek(index + 1),
      e.node === 'test' || e.detail.length > 32 ? 2850 : 1630,
    )
    return () => clearTimeout(id)
  }, [index, running, frozen, e, last])
  useEffect(() => {
    if (!e || !viewport.current) return
    const el = viewport.current.querySelector<HTMLElement>('.fl-board:is(.phone,.short)')
    const node = el?.querySelector<HTMLElement>('[data-flow="' + e.node + '"]')
    if (!el || !node) return
    const y = node.getBoundingClientRect().top - el.getBoundingClientRect().top
    const h = node.getBoundingClientRect().height
    if (y < 60 || y + h > el.clientHeight - 12)
      el.scrollTo({
        top: el.scrollTop + y - Math.max(56, (el.clientHeight - h) * 0.5),
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
  }, [e])
  const close = () => goto('canvas')
  if (!e)
    return (
      <div className="fl-no-frame">
        <Clapperboard />
        <b>尚未记录制作步骤</b>
        <Btn onClick={close}>回到创作台</Btn>
      </div>
    )
  const before = history[index - 1]?.frame
  const delta = before ? diffText(before.draft, e.frame.draft) : ''
  const snap = bookAt(b, e.frame)
  const jump = (i: number) => {
    roll(false)
    seek(i)
  }
  const point = (n?: NodeId) => {
    if (!n) return
    const rows = history.map((h, i) => (h.node === n ? i : -1)).filter(i => i !== -1)
    if (!rows.length) {
      toast('尚未记录「' + nodeTitle[n] + '」的交接。')
      return
    }
    jump(rows.find(i => i > index) ?? rows[0])
  }
  const toggle = () => {
    if (last) seek(0)
    roll(last || !running)
  }
  const fork = () => {
    const fresh = branchAt(e.frame)
    insert(fresh.mode === 'pro' ? fresh : begin(fresh))
  }
  return (
    <div className="fl-making" ref={viewport}>
      <LineContext.Provider
        value={{
          ...ctx,
          b: snap,
          live: undefined,
          inspect: point,
          play: o => {
            roll(false)
            ctx.play({ ...o, spec: snap.draft, practice: true })
          },
          goto: p => {
            if ((p === 'parallel' || p === 'rsi') && snap.reviews[0]) ctx.see(snap.reviews[0], p === 'rsi')
            else goto(p)
          },
        }}
      >
        <Board
          positions={positions}
          compactPositions={compact}
          change={(x, c) => (c ? shift(x) : move(x))}
          active={e.node}
          live={e.node}
          render={render}
          feedback={e.frame.cycle ? '第 ' + e.frame.cycle + ' 轮 · 反馈至玩法' : 'RSI 反馈至玩法'}
          openFeedback={() => point('test')}
          select={point}
          controls={
            <>
              <div className="fl-stage-label">
                <span>
                  <Clapperboard />
                  制作回放
                </span>
                <i />
                <button onClick={() => dialog('process')}>
                  <List />
                  <span>
                    {index + 1} / {history.length}
                    <em>
                      {' '}
                      · {modes[snap.mode]}
                      {snap.head ? ' · ' + ver(snap.head) : ''}
                    </em>
                  </span>
                </button>
              </div>
              <div className="fl-hud-controls">
                <Btn kind="ghost" icon={<GitBranch />} onClick={fork}>
                  用此稿新建
                </Btn>
                <Btn icon={<ArrowLeft />} onClick={close}>
                  退出回放
                </Btn>
              </div>
            </>
          }
          foot={<span className="fl-read-hint">回放中的排布和试玩不会改动原稿</span>}
        />
      </LineContext.Provider>
      <section className="fl-film" aria-label="制作时间线">
        <div className="fl-moment">
          <div className="fl-moment-actions">
            <IconBtn label="上一步" onClick={() => jump(index - 1)} disabled={!index}>
              <SkipBack />
            </IconBtn>
            <IconBtn
              className="fl-roll"
              label={last ? '重新回放' : running ? '暂停回放' : '继续回放'}
              onClick={toggle}
              disabled={end === 0}
            >
              {last ? <RotateCcw /> : running ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </IconBtn>
            <IconBtn label="下一步" onClick={() => jump(index + 1)} disabled={last}>
              <SkipForward />
            </IconBtn>
          </div>
          <div className="fl-moment-title">
            <small>{team[e.node]}</small>
            <b>{e.caption.replace(team[e.node], '')}</b>
          </div>
          <p title={e.detail + (delta ? ' ' + delta : '')}>
            {delta ? delta + '。' : ''}
            {e.detail}
          </p>
        </div>
        <div className="fl-scrub">
          <input
            type="range"
            min="0"
            max={end}
            step="1"
            value={index}
            onChange={ev => jump(Number(ev.target.value))}
            aria-label="制作进度"
            aria-valuetext={index + 1 + ' / ' + history.length + ' ' + e.caption}
          />
          <div>
            <i style={{ width: (end ? (100 * index) / end : 100) + '%' }} />
            {history.map((h, i) => (
              <b
                key={i}
                className={(i <= index ? 'lit ' : '') + (i === index ? 'now' : '')}
                style={{ left: (end ? (100 * i) / end : 100) + '%' }}
                title={h.caption}
              />
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
