import { useEffect, useRef, useState, useMemo } from 'react'
import { LoaderCircle, Pause, Play } from 'lucide-react'
import { unzlibSync, strFromU8 } from 'fflate'
import { bundle, launcher } from 'playfold:fleet'
import { mount, type FleetStart } from '../../../fleet/src/runtime.js'
import { embed, html } from '../../../fleet/src/template.js'
import { Chart } from '../../../fleet/src/map.js'
import { Transport, pilot, pilotNames, type Pilot } from '../../../fleet/src/pilot.ts'
import { labels, current as wave, type Spec, validateSpec, target } from '../../../fleet/src/rules.ts'
import { edition, type Ending, type DuelSession, type PortSession } from './record.ts'
import { prototypes, type Device } from '../bench/fleet.ts'
import { Btn, IconBtn } from '../../components/ui.tsx'
export function portable(d: Spec) {
  validateSpec(d)
  const js = strFromU8(unzlibSync(Uint8Array.from(atob(launcher), x => x.charCodeAt(0))))
  return html(bundle, js, d)
}
type Scene = ReturnType<typeof mount>
export type Clip = FleetStart
export function FlightPreview(props: {
  d: Spec
  slot: string
  white: boolean
  blocked: boolean
  onExpand: () => void
  onRun: (d: Device) => void
  start?: Clip
  onEnding: (v: Ending) => void
  onHarbor: (v: PortSession) => void
  onDuel?: (v: DuelSession) => void
  onPlay: (v: boolean) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<Scene | null>(null)
  const handlers = useRef(props)
  handlers.current = props
  const d = props.d,
    active = edition(d)
  const [state, set] = useState('loading')
  useEffect(() => {
    const root = host.current!.shadowRoot || host.current!.attachShadow({ mode: 'open' })
    embed(bundle, root)
    set('loading')
    const game = (scene.current = mount(root, {
      spec: d,
      slot: props.slot,
      white: props.white,
      autostart: props.start,
      blocked: () => handlers.current.blocked,
      canKey: ev => {
        const el = ev.composedPath()[0] as HTMLElement
        return (
          !!el &&
          (el.getRootNode() === root ||
            el === document.body ||
            el === host.current ||
            !!host.current?.closest('.bw-view')?.contains(el))
        )
      },
      full: () => handlers.current.onExpand(),
      onResult: x => {
        const { spec, ...report } = x
        handlers.current.onEnding({ ...report, run: edition(spec) })
      },
      onDuel: x => {
        const { spec, ...sample } = x
        handlers.current.onDuel?.({ ...sample, hard: spec.hard, run: edition(d) })
      },
      onHarbor: x => {
        const { spec, ...sample } = x
        handlers.current.onHarbor({ ...sample, run: edition(spec) })
      },
      onFinish: x => {
        const { spec, ...report } = x
        handlers.current.onRun({ ...report, run: edition(spec) })
      },
      onReady: () => set('ready'),
      onError: () => set('error'),
      onState: s => handlers.current.onPlay(s !== 'home'),
    }))
    if (props.start) host.current?.focus({ preventScroll: true })
    return () => {
      game.destroy()
      scene.current = null
      root.replaceChildren()
    }
  }, [active, props.white, props.start, props.slot])
  useEffect(() => {
    const game = scene.current
    if (!props.blocked || !game) return
    if (['flight', 'cut', 'command', 'port', 'duel'].includes(game.screen)) game.pause()
    if (game.screen === 'theater' && !game.paused) game.toggleFilm()
  }, [props.blocked])
  return (
    <div className="bw-mount">
      <div ref={host} className="bw-host" tabIndex={-1} />
      {state === 'loading' && (
        <div className="bw-loading">
          <LoaderCircle className="spin" />
          正在载入舰队
        </div>
      )}
    </div>
  )
}
function draw(c: Chart, node: HTMLCanvasElement, t: Transport, value: number) {
  if (!node.clientWidth || !node.clientHeight) return
  if (node.clientWidth !== c.width || node.clientHeight !== c.height)
    c.resize(node.clientWidth, node.clientHeight)
  c.frame(t.seek(value))
}
export function Parallel({ d, tryIt }: { d: Spec; tryIt: (s: Spec) => void }) {
  const [actor, setActor] = useState<Pilot>('focus')
  const group = useMemo(
    () =>
      [...new Set([...prototypes, d.mechanic])].map(mechanic => {
        const spec = { ...d, mechanic }
        const r = pilot(spec, actor)
        return { spec, sim: new Transport(spec, r.log), left: r.left }
      }),
    [actor, d],
  )
  const seconds = group[0].sim.f.schedule.duration
  const [t, seek] = useState(0)
  const [run, play] = useState(true)
  const el = useRef<HTMLDivElement>(null)
  const drawn = useRef<Chart[]>([])
  useEffect(() => {
    const nodes = Array.from(el.current!.querySelectorAll('canvas'))
    const charts = (drawn.current = nodes.map(x => new Chart(x)))
    return () => charts.forEach(x => x.destroy())
  }, [group])
  useEffect(() => {
    if (!run) return
    let prev = performance.now(),
      id = 0
    const loop = (v: number) => {
      const dt = Math.min((v - prev) * 0.0038, 0.27)
      prev = v
      seek(x => Math.min(seconds, x + dt))
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [run, seconds])
  useEffect(() => {
    if (t >= seconds) play(false)
  }, [t, seconds])
  useEffect(() => {
    const nodes = el.current!.querySelectorAll('canvas')
    group.forEach(({ sim }, i) => draw(drawn.current[i], nodes[i], sim, t))
  }, [t, group])
  return (
    <div className="bw-pair">
      <div className="bw-intro">
        <div>
          <h2>平行试玩</h2>
          <p>相同航线、相同策略。白模同步推进，可拖动到任一时刻。</p>
        </div>
        <select aria-label="脚本策略" value={actor} onChange={e => setActor(e.target.value as Pilot)}>
          {(['focus', 'reserve', 'early', 'panic', 'idle'] as const).map(k => (
            <option key={k} value={k}>
              {pilotNames[k]}
            </option>
          ))}
        </select>
      </div>
      <div className="bw-panels" ref={el}>
        {group.map(({ spec, sim, left }, i) => {
          const f = sim.seek(t)
          return (
            <section key={i}>
              <b>
                {'ABCD'[i]}　{labels[spec.mechanic]}
              </b>
              <div className="bw-feed">
                <canvas aria-label={labels[spec.mechanic] + '白模'} />
                <span>{f.left.toLocaleString('en-US')} 艘</span>
                <em>{wave(f) ? '第 ' + (f.round + 1) + ' 波' : '就位'}</em>
              </div>
              <p>
                最终生还 <strong>{left}</strong> 艘 · {left >= target(spec) ? '达标' : '未达标'}
              </p>
              <Btn icon={<Play />} onClick={() => tryIt(spec)}>
                试玩白模
              </Btn>
            </section>
          )
        })}
      </div>
      <div className="bw-scrub">
        <IconBtn
          label={run ? '暂停推演' : '播放推演'}
          onClick={() => {
            if (t >= seconds) seek(0)
            play(!run)
          }}
        >
          {run ? <Pause /> : <Play />}
        </IconBtn>
        <input
          aria-label="同步进度"
          type="range"
          min={0}
          max={seconds}
          step=".05"
          value={t}
          onChange={e => {
            play(false)
            seek(+e.target.value)
          }}
        />
        <span>
          {Math.floor(t)} / {Math.ceil(seconds)} 秒
        </span>
      </div>
      <p>橙色为来袭，紫色含假航迹，蓝色为已散阵。显示本条航线的脚本结果，独立复验见质量 Bench。</p>
    </div>
  )
}
