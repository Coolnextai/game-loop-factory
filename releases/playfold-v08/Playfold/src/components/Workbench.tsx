import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowDown,
  Play,
  Pause,
  RotateCcw,
  Keyboard,
  Volume2,
  VolumeX,
  Maximize,
  Plus,
  Monitor,
  GitFork,
  Columns2,
  ScanLine,
  Check,
  ChevronDown,
  MoreHorizontal,
  Flag,
  X,
  Rewind,
  Smartphone,
  Waypoints,
  Orbit,
} from 'lucide-react'
import { Graphics } from '../runtime/Graphics.tsx'
import { RouteView } from './RouteView.tsx'
import { Stage, Picture } from '../runtime/Stage.tsx'
import { emptySnap } from '../runtime/runner.ts'
import { marker, refName, runRecord, shortName } from '../core/project.ts'
import { clock } from '../core/replay.ts'
import { timeStr, floorY } from '../core/play.ts'
import { shot } from '../core/footage.ts'
import { featuredVersions } from '../core/production.ts'
import { pitch } from '../core/branches.ts'
import { has, diff, type Spec } from '../core/spec.ts'
import { useStudio } from '../studio.tsx'
import { IconBtn, Btn } from './ui.tsx'

function Keys() {
  const ui = useStudio()
  const s = ui.draft || ui.s
  return (
    <div className="key-hints">
      {s.mission === 'flight' ? (
        <>
          <span>
            <kbd>A D</kbd>转向
          </span>
          <span>
            <kbd>W S</kbd>升降
          </span>
          <span>
            <kbd>E</kbd>减速
          </span>
          {has(s, 'impulse') && (
            <span>
              <kbd>Shift</kbd>推进
            </span>
          )}
          {has(s, 'compass') && (
            <span>
              <kbd>Q</kbd>扫描
            </span>
          )}
        </>
      ) : s.kind === 'space' ? (
        <>
          <span>
            <kbd>WASD</kbd>移动
          </span>
          <span>
            <kbd>Space</kbd>
            {has(s, 'jets') ? '二次点火' : '跳跃'}
          </span>
          {has(s, 'impulse') && (
            <span>
              <kbd>Shift</kbd>推进
            </span>
          )}
          {s.mission !== 'escape' && (
            <span>
              <kbd>E</kbd>
              {has(s, 'rail') ? '磁轨 / 接通' : '接通'}
            </span>
          )}
          {has(s, 'compass') && (
            <span>
              <kbd>Q</kbd>扫描
            </span>
          )}
          {has(s, 'service') && (
            <span>
              <kbd>F</kbd>维修
            </span>
          )}
        </>
      ) : s.kind === 'grow' ? (
        <>
          <span>
            <kbd>1</kbd> – <kbd>4</kbd> 选择行动
          </span>
          <span>每天一次行动</span>
        </>
      ) : (
        <>
          <span>
            <kbd>
              <ArrowLeft />
            </kbd>
            <kbd>
              <ArrowRight />
            </kbd>
            {s.kind === 'rally' ? '转向' : '移动'}
          </span>
          <span>
            <kbd>Space</kbd>
            {s.kind === 'rally' ? '加速' : has(s, 'double') ? '跳跃 / 二段跳' : '跳跃'}
          </span>
          {has(s, 'glide') && <span>长按滑翔</span>}
          {has(s, 'dash') && (
            <span>
              <kbd>X</kbd>冲刺
            </span>
          )}
          {s.kind === 'rally' && (
            <span>
              <kbd>
                <ArrowDown />
              </kbd>
              刹车
            </span>
          )}
        </>
      )}
    </div>
  )
}
export function Workbench() {
  const ui = useStudio()
  const { s, w, v, p, open, runner, settings, configure, draft, mark, modal, navOpen } = ui
  const [snap, set] = useState(emptySnap),
    [full, setFull] = useState(false)
  const [timeline, showTime] = useState(false)
  const always = useRef<HTMLDivElement>(null)
  const current = draft || s
  const map = ui.island && current.kind === 'jump' && ui.panel === 'design' ? ui.island : undefined
  const playing = snap.phase === 'live' || snap.phase === 'replay',
    replaying = snap.phase === 'replay'
  const reset = () => {
    if (map) ui.showMap()
    runner.current?.reset()
    showTime(false)
    ui.tag()
    ui.pin(false)
  }
  const toggle = () => {
    const r = runner.current
    if (!r) return
    if (map) ui.showMap()
    if (playing) r.pause()
    else {
      ui.pin(false)
      ui.tag()
      r.start()
      r.c.canvas.focus({ preventScroll: true })
    }
  }
  const playAtEntry = useRef(ui.editNode === 'build')
  useEffect(() => {
    if (playAtEntry.current && snap.ready && !modal && !ui.parallel) {
      playAtEntry.current = false
      toggle()
    }
  }, [snap.ready, modal, ui.parallel])
  const mute = () => configure({ sound: !settings.sound })
  function tag(pos?: { x: number; y: number }) {
    const r = runner.current
    if (!r) return
    r.pause()
    const m = marker(r.game, r.trace(), pos)
    if (s.kind === 'jump' && pos) {
      const i = r.game.islands.findIndex(
        (a, i) =>
          pos.x + r.game.state.cam >= a.x &&
          pos.x + r.game.state.cam <= a.x + a.w &&
          Math.abs(pos.y - floorY(r.game, i)) < 92,
      )
      if (i >= 0) m.location = '选中第 ' + (i + 1) + ' 座岛 · ' + m.location
    }
    ui.pin(false)
    ui.tag(m)
    ui.setPanel('producer')
    requestAnimationFrame(() => {
      ui.promptRef.current?.focus({ preventScroll: true })
      if (innerWidth < 800) ui.promptRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
  }
  function theater() {
    if (ui.pinning) ui.pin(false)
    if (map) ui.showMap()
    setFull(true)
    requestAnimationFrame(() => runner.current?.c.canvas.focus({ preventScroll: true }))
  }
  useEffect(() => {
    if (!full) return
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = old
    }
  }, [full])
  useEffect(() => {
    showTime(false)
  }, [v.id])
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.code === 'Escape') ui.pin(false)
    }
    if (ui.pinning) window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [ui.pinning])
  const cuts = p.runs.find(x => x.revision === v.id)
  const canReplay = !!snap.total || !!cuts
  function replay() {
    const r = runner.current
    if (!r || !canReplay) return
    if (timeline) {
      showTime(false)
      if (replaying) r.pause()
      return
    }
    r.pause()
    ui.pin(false)
    showTime(true)
    if (!snap.total && cuts) r.load(cuts.trace)
    else if (snap.total) r.seek(Math.max(0, snap.frame - 120))
  }
  const status = map
    ? '落点预演'
    : replaying
      ? '正在回放'
      : draft
        ? '设计预览'
        : ui.pinning
          ? '选择位置'
          : snap.phase === 'hold'
            ? '已暂停'
            : snap.phase === 'live'
              ? '试玩中'
              : snap.phase === 'finished'
                ? '本局结束'
                : '实时预览'
  return (
    <main className="canvas-scroll" ref={always}>
      <div
        className={
          'workbench' +
          (current.kind === 'grow' ? ' grow-workbench' : '') +
          (settings.touch ? ' has-touch' : '')
        }
      >
        <div className="game-tools">
          <div className="live-title">
            <span className={'status-dot' + (!playing && snap.phase === 'hold' ? ' paused' : '')} />
            <b>{status}</b>
            <span className="mini-divider" />
            <button className="version-drop" onClick={() => open('versions')} title="查看所有版本">
              {refName(v)} · {v.source === '自动进化' ? pitch(v.spec).title : v.title}
              <ChevronDown size={14} />
            </button>
          </div>
          <div className="device-tools" role="group" aria-label="操作方式">
            <IconBtn
              label="桌面操作"
              aria-pressed={!settings.touch}
              onClick={() => configure({ touch: false })}
            >
              <Monitor />
            </IconBtn>
            <IconBtn
              label="显示触控按键"
              aria-pressed={settings.touch}
              onClick={() => configure({ touch: true })}
            >
              <Smartphone />
            </IconBtn>
          </div>
          <div className="game-actions">
            {current.kind === 'space' && <Graphics runner={runner} status={snap.renderer} />}
            <IconBtn label="重新开始 (R)" onClick={reset}>
              <RotateCcw />
            </IconBtn>
            <IconBtn
              label={settings.sound ? '静音' : '打开声音'}
              aria-pressed={settings.sound}
              onClick={mute}
            >
              {settings.sound ? <Volume2 /> : <VolumeX />}
            </IconBtn>
            <IconBtn className="key-help" label="操作说明" onClick={() => open('hotkeys')}>
              <Keyboard />
            </IconBtn>
            <IconBtn label="全屏试玩" onClick={theater}>
              <Maximize />
            </IconBtn>
            <span className="mini-divider" />
            <Btn
              kind={playing ? 'tint' : 'primary'}
              className="play-toggle"
              icon={playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
              onClick={toggle}
              disabled={!snap.ready}
            >
              {playing
                ? '暂停'
                : snap.phase === 'hold'
                  ? '继续'
                  : snap.phase === 'finished'
                    ? '重玩'
                    : '试玩'}
            </Btn>
          </div>
        </div>
        <div className="viewport">
          <Stage
            key={v.id}
            s={current}
            images={w.library}
            runner={runner}
            sound={settings.sound}
            onChange={set}
            off={ui.parallel || !!modal || navOpen || !!ui.busy || !!map}
            full={full}
            leaveFull={() => setFull(false)}
            toggleSound={mute}
            touch={settings.touch}
            pin={ui.pinning ? tag : undefined}
            mark={mark?.pos}
            done={(g, trace, assisted) => {
              if (draft) return
              const rec = runRecord(v.id, g, trace, assisted)
              ui.patch(p => ({ ...p, runs: [rec, ...p.runs].slice(0, 60) }))
            }}
          />
          {map && <RouteView s={current} index={map} />}
        </div>
        <div className={'game-caption' + (timeline ? ' scrubbing' : '')}>
          {map ? (
            <>
              <span className="pin-instruction">按满速助跑预演起跳，虚线显示预测路线。可拖动岛屿微调。</span>
              <button className="text-action" onClick={() => ui.showMap()}>
                返回试玩
              </button>
            </>
          ) : timeline ? (
            <div className="timeline-controls">
              <IconBtn
                label={replaying ? '暂停回放' : '播放回放'}
                onClick={() => (replaying ? runner.current?.pause() : runner.current?.watch())}
              >
                {replaying ? <Pause /> : <Play />}
              </IconBtn>
              <span className="mono-time">{clock(s, snap.frame, true)}</span>
              <input
                aria-label="操作回放进度"
                type="range"
                min={0}
                max={Math.max(1, snap.total)}
                value={snap.frame}
                onChange={e => runner.current?.seek(+e.target.value)}
              />
              <span className="mono-time">{clock(s, snap.total)}</span>
              <button className="text-action" disabled={!!draft} onClick={() => tag()}>
                <GitFork />
                从这里改
              </button>
              <IconBtn label="收起回放" onClick={replay}>
                <X />
              </IconBtn>
            </div>
          ) : (
            <>
              {ui.pinning ? (
                <span className="pin-instruction">点击场景，把具体位置和这一帧带进对话</span>
              ) : (
                <Keys />
              )}
              <div className="caption-actions">
                {snap.frame > 0 && s.kind !== 'grow' && (
                  <span className="mono-time">{timeStr(snap.frame)}</span>
                )}
                {!ui.pinning && !canReplay && s.kind === 'space' && (
                  <button
                    className="text-action voyage-action"
                    title="试玩完整远征"
                    onClick={() => ui.startVoyage()}
                  >
                    <Orbit />
                    多章远征
                  </button>
                )}
                {!ui.pinning && !canReplay && s.kind === 'jump' && (
                  <button className="text-action route-action" onClick={() => ui.showMap(1)}>
                    <Waypoints />
                    落点预演
                  </button>
                )}
                {!ui.pinning && canReplay && (
                  <button className="text-action" onClick={replay}>
                    <Rewind />
                    回放
                  </button>
                )}
                <button
                  className={'text-action pin-action' + (ui.pinning ? ' active' : '')}
                  disabled={!!draft}
                  title="点击画面，在这一帧提出修改"
                  onClick={() => ui.pin(!ui.pinning)}
                >
                  {ui.pinning ? <X /> : <ScanLine />}
                  {ui.pinning ? '取消' : '定格修改'}
                </button>
              </div>
            </>
          )}
        </div>
        <Gallery />
      </div>
    </main>
  )
}
export function SceneStill({ s, label, width = 416 }: { s: Spec; label?: string; width?: number }) {
  const { w } = useStudio()
  const game = useMemo(() => shot(s), [s])
  return <Picture s={s} images={w.library} game={game} label={label} width={width} />
}
export function Gallery() {
  const { p, v, select, open, compare, main, draft, runner, openParallel } = useStudio()
  const choices = featuredVersions(p)
  const classic = !p.controlled && !p.versions.some(x => x.spec.mission)
  const caption = (r: typeof v) => {
    const d = pitch(r.spec)
    if (r.source === '自动进化') {
      const base = p.versions.find(x => x.id === r.parent)!
      return diff(base.spec, r.spec).slice(0, 2).join(' · ')
    }
    if (p.controlled || (r.parent && (r.source !== '平行探索' || (r.num > 3 && r.by !== '核心玩法'))))
      return r.note
    return d.short
  }
  const track = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const t = track.current
    const el = t?.querySelector<HTMLButtonElement>('[aria-pressed=true]')
    if (!t || !el) return
    if (el.offsetLeft + el.offsetWidth > t.scrollLeft + t.clientWidth - 8)
      t.scrollLeft = el.offsetLeft + el.offsetWidth - t.clientWidth + 8
    if (el.offsetLeft < t.scrollLeft + 5) t.scrollLeft = el.offsetLeft - 5
  }, [v.id])
  function duo() {
    const b = p.versions.find(a => a.id === v.parent) || p.versions.find(a => a.id !== v.id)
    if (!b) return
    const recorded = runner.current?.trace()
    const trace = !draft && recorded?.inputs.length ? recorded : undefined
    if (trace) compare({ a: v.id, b: b.id, trace, source: '当前试玩' })
    else openParallel()
  }
  return (
    <section className="gallery" aria-label="平行版本">
      <div className="gallery-head">
        <h2>
          <GitFork size={18} />
          平行版本<span>{p.versions.length}</span>
        </h2>
        <div className="gallery-tools">
          {p.head !== v.id && (
            <button className="text-action accent on-top" onClick={() => main(v.id)}>
              <Flag />
              设为主版本
            </button>
          )}
          {
            <button className="text-action explore" onClick={() => open('reframe')}>
              <Waypoints />
              {p.controlled ? '单变量' : classic ? '探索新玩法' : '再探索'}
            </button>
          }
          <button className="text-action branch-now" onClick={() => open('branch')}>
            <Plus />
            新建分支
          </button>
          <Btn
            kind="tint"
            className="compare-btn"
            icon={<Columns2 />}
            disabled={p.versions.length < 2}
            onClick={duo}
          >
            平行试玩
          </Btn>
          {p.versions.length > 3 && (
            <IconBtn label="全部版本" onClick={() => open('versions')}>
              <MoreHorizontal />
            </IconBtn>
          )}
        </div>
      </div>
      <div className="version-track" ref={track}>
        {choices.map(r => (
          <button
            className="version"
            key={r.id}
            onClick={() => select(r.id)}
            aria-pressed={r.id === v.id}
            aria-label={shortName(r)}
            title={r.note}
          >
            <div className="version-scene">
              <SceneStill s={r.spec} label={r.title} />
              <span className="version-number">{refName(r)}</span>
              {r.id === v.id && (
                <span className="picked">
                  <Check size={12} strokeWidth={3.4} />
                </span>
              )}
            </div>
            <div className="version-line">
              <strong>
                {r.source === '自动进化'
                  ? pitch(r.spec).title
                  : classic && r.num <= 3
                    ? pitch(r.spec).verb
                    : r.title}
              </strong>
              {r.id === p.head && <span className="head-tag">主版本</span>}
            </div>
            <div className="version-caption">{caption(r)}</div>
          </button>
        ))}
      </div>
    </section>
  )
}
