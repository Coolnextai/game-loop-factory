import { useEffect, useRef, useState } from 'react'
import { Check, Play, RotateCcw } from 'lucide-react'
import { useAtlas } from '../tide/Film.tsx'
import { paint } from '../tide/paint.ts'
import { F, J, K, JUMP, L, LEFT, RIGHT, tick, instructions } from '../tide/world.ts'
import { voyageTip } from '../tide/voyage.ts'
import { type Lane, levelText } from './levels.ts'
import {
  capture,
  fieldGame,
  fieldResult,
  saveSession,
  trialEnded,
  type Attempt,
  type FieldSession,
} from './field.ts'
import { writeEvent } from './line.ts'
import { useWorkshop } from './context.tsx'

const map: Record<string, number> = {
  KeyA: LEFT,
  KeyD: RIGHT,
  ArrowLeft: LEFT,
  ArrowRight: RIGHT,
  KeyJ: J,
  KeyK: K,
  KeyF: F,
  KeyL: L,
  Space: JUMP,
  ArrowUp: JUMP,
}
function FieldRun({ lane, segment, done }: { lane: Lane; segment: number; done: (r: Attempt) => void }) {
  const { a, error } = useAtlas()
  const [state] = useState(() => ({
    game: fieldGame(lane, segment),
    held: new Map<string, number>(),
    trace: [] as number[],
    tap: 0,
    finished: false,
  }))
  const btns: [[number, string], [number, string], ...[number, string][]] = [
    [LEFT, '←'],
    [RIGHT, '→'],
  ]
  const { d } = lane,
    g = state.game
  const ref = useRef<HTMLCanvasElement>(null)
  const [status, say] = useState('')
  const [started, set] = useState(false)
  const isBoard = !!(d.voyage || d.sigil)
  if (!d.wind) btns.push([J, d.voyage ? 'J 直行' : 'J 动作'], [K, d.voyage ? 'K 变轨' : 'K 技能'])
  if (d.voyage?.weave) btns.push([F, 'F 联动'])
  btns.push(
    [JUMP, isBoard ? '重置' : d.wind ? '起跳 / 发力' : '跳跃'],
    [L, isBoard ? 'L 撤回' : d.wind ? 'L 重置' : 'L 护幕'],
  )
  function finish() {
    if (state.finished || !state.trace.some(Boolean)) return
    state.finished = true
    done(capture(g, state.trace))
  }
  function press(id: string, bit: number) {
    state.held.set(id, bit)
    state.tap |= bit
  }
  useEffect(() => {
    if (!a || !ref.current) return
    const c = ref.current.getContext('2d')!
    let last = performance.now(),
      buffer = 0,
      id = 0
    const clear = () => {
      state.held.clear()
      state.tap = 0
      last = performance.now()
      buffer = 0
    }
    const down = (e: KeyboardEvent) => {
      if (e.isComposing || e.metaKey || e.altKey || e.ctrlKey || !map[e.code]) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.repeat || (map[e.code] === F && !d.voyage?.weave) || (d.wind && map[e.code] & (J | K))) return
      press('k' + e.code, map[e.code])
    }
    const up = (e: KeyboardEvent) => state.held.delete('k' + e.code)
    const frame = (now: number) => {
      if (document.hidden) {
        clear()
        id = requestAnimationFrame(frame)
        return
      }
      buffer += Math.min(100, Math.max(0, now - last)) * 0.06
      last = now
      for (; buffer >= 1; buffer--) {
        let mask = state.tap
        for (const bit of state.held.values()) mask |= bit
        if (mask & F) mask = F
        if (mask) {
          state.tap = 0
          set(true)
        }
        tick(g, mask)
        state.trace.push(mask)
        if (trialEnded(g)) {
          if (state.trace.some(Boolean)) finish()
          else {
            say('未收到操作，未保存记录。请返回后重试。')
            state.finished = true
          }
          return
        }
      }
      paint(c, g, a, { box: true, hud: true, independent: true })
      c.canvas.dataset.frame = String(g.t)
      const hint = g.voyage ? voyageTip(g.voyage, g.t, true) : instructions(g)
      say(hint)
      id = requestAnimationFrame(frame)
    }
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', clear)
    id = requestAnimationFrame(frame)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', clear)
      cancelAnimationFrame(id)
    }
  }, [a, state])
  return (
    <>
      <canvas aria-label="独立试玩白模" ref={ref} width={1280} height={720} />
      <p className="pc-hint">{error ? '白模资源未能载入，请退出重试。' : status || '正在加载白模…'}</p>
      <div className="pc-pad">
        {btns.map(([k, label]) => (
          <button
            key={k}
            onPointerDown={e => {
              e.preventDefault()
              e.currentTarget.setPointerCapture(e.pointerId)
              press('p' + e.pointerId, k)
            }}
            onLostPointerCapture={e => state.held.delete('p' + e.pointerId)}
            onClick={e => {
              if (!e.detail) state.tap |= k
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="pc-actions">
        <small>单段最长 90 秒</small>
        <button onClick={finish} disabled={!started}>
          结束本次
        </button>
      </div>
    </>
  )
}
export function FieldPlayer({ lane, segment, close }: { lane: Lane; segment: number; close: () => void }) {
  const w = useWorkshop()
  const [phase, change] = useState<'ready' | 'first' | 'ask' | 'again' | 'finish'>('ready')
  const [session, store] = useState<FieldSession>()
  const result = session && fieldResult(session)
  function submit() {
    if (!session || !result) return
    if (
      w.update(p =>
        writeEvent(
          saveSession(p, session),
          [p.order.workflow ? 'probe' : 'trial'],
          '白模独立试玩 · ' + lane.code,
          (result.first.passed ? '首次完成' : '首次未完成') + (session.again ? ' · 主动加玩' : ' · 结束试玩'),
        ),
      )
    )
      close()
  }
  if (phase === 'first' || phase === 'again')
    return (
      <FieldRun
        key={phase}
        lane={lane}
        segment={segment}
        done={attempt => {
          if (phase === 'first') {
            store({ d: lane.d, segment, first: attempt, at: Date.now() })
            change('ask')
          } else if (session) {
            store({ ...session, again: attempt })
            change('finish')
          }
        }}
      />
    )
  if (!session || !result)
    return (
      <>
        <div className="pc-prose pc-focus">
          <b>
            {lane.code} · {lane.name}
          </b>
          <p>{levelText(lane, segment).goal}</p>
        </div>
        <p>请让试玩者自己完成这一段。保留目标和操作说明，关闭参考答案与自动引航。</p>
        <small className="pc-muted">
          仅点击保存后才把按键与时间记录写入本项目，用于复现卡点。关闭面板会放弃这次记录。
        </small>
        <div className="pc-actions">
          <button onClick={close}>取消</button>
          <button className="pc-primary" onClick={() => change('first')}>
            <Play />
            开始独立试玩
          </button>
        </div>
      </>
    )
  const x = result.first
  return (
    <>
      <div className="pc-prose pc-focus">
        <b>{x.passed ? '首轮完成' : '首轮未完成'}</b>
        <p>
          首次操作 {(x.first / 60).toFixed(1)} 秒 · 最长停顿 {(x.pause / 60).toFixed(1)} 秒 · 撤回 {x.undo} 次
          · 重置 {x.reset} 次
        </p>
        {result.again && (
          <p>
            再次试玩{result.again.passed ? '完成' : '未完成'}
            {x.prize && result.again.prize && x.prize !== result.again.prize ? '，换了另一种奖励' : ''}。
          </p>
        )}
      </div>
      <small className="pc-muted">操作已在同一白模复现。只有再次实际操作，才计作加玩。</small>
      <div className="pc-actions">
        {!result.again && (
          <button onClick={() => change('again')}>
            <RotateCcw />
            再来一次
          </button>
        )}
        <button className="pc-primary" disabled={!!w.p.job} onClick={submit}>
          <Check />
          {w.sample ? '另存项目并记录' : '保存试玩记录'}
        </button>
      </div>
    </>
  )
}
