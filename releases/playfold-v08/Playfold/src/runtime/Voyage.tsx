import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ChevronRight,
  FastForward,
  Wind,
  Shield,
  Volume2,
  VolumeX,
  Minimize2,
  Expand,
  Pause,
  Play,
  RotateCcw,
  X,
  Orbit,
  CircleDot,
  MoveUpRight,
} from 'lucide-react'
import { type Game, result, timeStr } from '../core/play.ts'
import { tips, has, hash, goal } from '../core/spec.ts'
import { type Runner, emptySnap, type Trace } from './runner.ts'
import { Graphics } from './Graphics.tsx'
import { Stage } from './Stage.tsx'
import { spaceBack, urlFor, type Library } from './art.ts'
import { type Campaign, type Logbook, debrief, upgrades } from './campaign.ts'
import './voyage.css'

function flightTips(s: Campaign['episodes'][number]['spec']) {
  if (s.mission === 'flight')
    return (
      '摇杆左右转向，上下升降。按住「减速」微调，穿过橙色引力环。' +
      (has(s, 'oxygen') ? '靠近蓝环时留意氧气净收益。' : '')
    )
  if (s.mission === 'escape')
    return (
      '拖动摇杆移动。点「跳跃」越过断口，连续冲过安全门。' +
      (has(s, 'impulse') ? '点「推进」拉开距离。' : '') +
      '不要让冰裂追上。'
    )
  return [
    '左手拖动摇杆移动，右手点「跳跃」越过断口。',
    has(s, 'rail') ? '起点按「磁轨」腾空，光标进入蓝区时点「充能」。' : '',
    has(s, 'impulse') ? '点「推进」向前冲刺。' : '',
    has(s, 'compass') ? '点「扫描」查看侧翼路线。' : '',
    has(s, 'sync')
      ? '靠近橙色圆环，光标进入蓝区时点「校准」。若已收集本站日志，直接点「接通」。'
      : '靠近橙色圆环点「接通」。',
    has(s, 'service') ? '装甲受损时，可在站点消耗 8 秒氧气维修。' : '',
    '到星门后点「启动」。',
  ].join('')
}
type View = 'intro' | 'flight' | 'camp' | 'defeat' | 'complete'
const num = (n: number) => String(n).padStart(2, '0')
function readSession(key: string, n: number) {
  try {
    const rows = JSON.parse(localStorage.getItem(key) || 'null')
    if (
      !Array.isArray(rows) ||
      rows.length >= n ||
      !rows.every(
        r =>
          r &&
          Number.isInteger(r.logs) &&
          r.logs >= 0 &&
          r.logs <= 5 &&
          Number.isInteger(r.seconds) &&
          r.seconds >= 0 &&
          r.seconds <= 301 &&
          Number.isInteger(r.damage) &&
          r.damage >= 0 &&
          r.damage < 100,
      )
    )
      return []
    return rows as Logbook[]
  } catch {
    return []
  }
}
function saveSession(key: string, rows: Logbook[]) {
  try {
    if (rows.length) localStorage.setItem(key, JSON.stringify(rows))
    else localStorage.removeItem(key)
  } catch {
    /* Private browsing still supports the current session. */
  }
}
export function Voyage({
  name,
  campaign: c,
  images,
  close,
  returnLabel = '返回创作台',
  observe,
}: {
  name: string
  campaign: Campaign
  images: Library
  close?: () => void
  returnLabel?: string
  observe?: (index: number, g: Game, t: Trace, assisted: boolean) => void
}) {
  const persistence = 'playfold-voyage-' + hash(JSON.stringify([name, c]))
  const [saved, save] = useState(() => readSession(persistence, c.episodes.length))
  const [view, show] = useState<View>('intro')
  const [entries, record] = useState<Logbook[]>([])
  const [index, travel] = useState(0)
  const [gear, choose] = useState('')
  const [sound, enable] = useState(false)
  const [snap, receive] = useState(emptySnap),
    [full, expand] = useState(false)
  const [reason, lost] = useState('')
  const r = useRef<Runner | null>(null),
    armed = useRef(false)
  const ep = c.episodes[index],
    last = index === c.episodes.length - 1
  const [spec, equip] = useState(ep.spec)
  const next = c.episodes[Math.min(index + 1, c.episodes.length - 1)]
  const stats = debrief(c, entries)
  const playing = view === 'flight' && snap.phase === 'live'
  const kits = upgrades(next.spec)
  const intro = view === 'intro',
    camp = view === 'camp',
    ending = view === 'complete'
  const art = intro && !ep.spec.art ? 'odyssey' : spaceBack(camp ? next.spec : ep.spec)
  const begin = (i: number, id = '') => {
    const start = c.episodes[i]
    const kit = upgrades(start.spec).find(x => x.id === id)
    if (i === 0) {
      record([])
      save([])
      saveSession(persistence, [])
    }
    armed.current = true
    receive(emptySnap())
    travel(i)
    choose(id)
    equip(kit?.spec || start.spec)
    show('flight')
  }
  const exit = () => {
    r.current?.pause()
    expand(false)
    travel(0)
    show('intro')
  }
  const done = (g: Game, trace: Trace, assisted: boolean) => {
    observe?.(index, g, trace, assisted)
    expand(false)
    if (g.state.status === 'lost') {
      lost(result(g))
      show('defeat')
      return
    }
    const updated = [
      ...entries.slice(0, index),
      { logs: g.state.score, seconds: Math.ceil(g.state.t / 60), damage: g.state.crashes, kit: gear },
    ]
    record(updated)
    const keep = last ? [] : updated
    save(keep)
    saveSession(persistence, keep)
    show(last ? 'complete' : 'camp')
  }
  useEffect(() => {
    if (view === 'flight' && snap.ready && armed.current && snap.phase === 'ready') {
      armed.current = false
      r.current?.start()
      r.current?.c.canvas.focus({ preventScroll: true })
    }
  }, [view, snap.ready, snap.phase])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && view !== 'flight') close?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, close])
  const resume = () => {
    if (!saved.length) return
    record(saved)
    travel(saved.length - 1)
    show('camp')
  }
  return (
    <div className={'voyage' + (view === 'flight' ? ' running' : '')} lang="zh-CN">
      {view === 'flight' ? (
        <div className="flight-view">
          <header>
            <div className="mission-name">
              <small>第 {num(index + 1)} 章</small>
              <b>{ep.title}</b>
            </div>
            <div className="flight-tools">
              <Graphics runner={r} status={snap.renderer} />
              <button
                title="重新挑战本章"
                aria-label="重新挑战本章"
                onClick={() => {
                  r.current?.reset()
                  r.current?.start()
                }}
              >
                <RotateCcw />
              </button>
              <button title="声音" aria-label="声音" onClick={() => enable(!sound)}>
                {sound ? <Volume2 /> : <VolumeX />}
              </button>
              <button title="全屏" aria-label="全屏" onClick={() => expand(!full)}>
                {full ? <Minimize2 /> : <Expand />}
              </button>
              <button
                title={playing ? '暂停' : '继续'}
                aria-label={playing ? '暂停' : '继续'}
                onClick={() => (playing ? r.current?.pause() : r.current?.start())}
              >
                {playing ? <Pause /> : <Play />}
              </button>
              <button title="返回标题画面" aria-label="返回标题画面" onClick={exit}>
                <X />
              </button>
            </div>
          </header>
          <Stage
            key={index}
            s={spec}
            runner={r}
            images={images}
            sound={sound}
            toggleSound={() => enable(!sound)}
            full={full}
            leaveFull={() => expand(false)}
            onChange={receive}
            done={done}
            cinematic
          />
          <footer>
            <b>{goal(spec)}</b>
            <span className="mission-keys">{tips(spec)}</span>
            <span className="mission-pad">{flightTips(spec)}</span>
          </footer>
        </div>
      ) : (
        <>
          <img className="voyage-bg" src={urlFor(art, images)} alt="" />
          <div className="voyage-shade" />
          <header className="voyage-head">
            <div>
              <Orbit /> <span>ORBITAL SURVEY</span>
              <i /> <span>环海远征队</span>
            </div>
            {close && (
              <button className="leave-voyage" onClick={close}>
                <X size={15} />
                {returnLabel}
              </button>
            )}
          </header>
          <div className="voyage-body">
            <div className="voyage-over">
              <span />
              {intro
                ? '远征档案   /   ' + num(c.episodes.length) + ' 章'
                : camp
                  ? '第 ' + num(index + 2) + ' 章   /   选择一项装备'
                  : ending
                    ? '远征结束   /   ' + (stats.full ? '隐藏结局' : '归航结局')
                    : '第 ' + num(index + 1) + ' 章   /   信号丢失'}
            </div>
            <h1 className={intro ? 'voyage-title' : ''}>
              {intro ? name : camp ? next.title : ending ? stats.title : '偏离航线'}
            </h1>
            <p>{intro ? ep.text : camp ? next.text : ending ? stats.text : reason}</p>
            {intro && (
              <>
                <div className="voyage-begin">
                  <button className="mission-go" onClick={() => begin(0)}>
                    开始远征 <ArrowRight />
                  </button>
                  {saved.length > 0 && (
                    <button className="mission-back" onClick={resume}>
                      继续第 {saved.length + 1} 章 <ChevronRight />
                    </button>
                  )}
                </div>
                <div className="mission-hint mission-pad">横屏可展开视野　左手摇杆移动　右手跳跃与互动</div>
                <div className="mission-hint mission-keys">
                  WASD 移动　空格 跳跃　E 接通{has(ep.spec, 'impulse') ? '　Shift 推进' : ''}
                  {has(ep.spec, 'compass') ? '　Q 扫描' : ''}
                </div>
              </>
            )}
            {camp && (
              <>
                <div className="loadout">
                  {kits.map(kit => {
                    const Icon =
                      kit.id === 'air'
                        ? Wind
                        : kit.id === 'jets'
                          ? MoveUpRight
                          : kit.id === 'shield' || kit.id === 'armor'
                            ? Shield
                            : FastForward
                    return (
                      <button key={kit.id} onClick={() => begin(index + 1, kit.id)}>
                        <Icon />
                        <span>
                          <b>{kit.name}</b>
                          <small>{kit.note}</small>
                        </span>
                        <ChevronRight />
                      </button>
                    )
                  })}
                </div>
                <div className="mission-hint">
                  仅下一章生效　·　已找回 {stats.found} / {stats.possible} 份日志
                </div>
              </>
            )}
            {ending && (
              <>
                <div className="voyage-tally">
                  <span>
                    日志{' '}
                    <b>
                      {stats.found} / {stats.possible}
                    </b>
                  </span>
                  <span>
                    航行时间 <b>{timeStr(stats.seconds * 60)}</b>
                  </span>
                  <span>
                    受损 <b>{stats.damage} 次</b>
                  </span>
                </div>
                {stats.possible > 0 && !stats.full && (
                  <p className="end-clue">沿蓝色信号收集所有航行日志，能读到另一段结局。</p>
                )}
              </>
            )}
            {(ending || view === 'defeat') && (
              <>
                {!ending && (
                  <p className="end-clue">
                    跳起后再使用推进，或沿侧翼的连续甲板绕行。即使没有找齐日志也可以返回。
                  </p>
                )}
                <div className="voyage-begin">
                  <button className="mission-go" onClick={() => (ending ? begin(0) : begin(index, gear))}>
                    {ending ? '重新远征' : '重试本章'} <RotateCcw />
                  </button>
                  <button className="mission-back" onClick={exit}>
                    返回标题
                  </button>
                </div>
              </>
            )}
          </div>
          <footer className="voyage-foot">
            <span>
              <CircleDot size={14} />
              {c.episodes[0].title}
            </span>
            <div>
              {c.episodes.map((ep, i) => (
                <i key={i} aria-label={ep.title} className={i <= index ? 'lit' : ''} />
              ))}
            </div>
            <span>{c.episodes.at(-1)!.title}</span>
          </footer>
        </>
      )}
    </div>
  )
}
