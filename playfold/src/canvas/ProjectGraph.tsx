import { useEffect, useRef, useLayoutEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Play,
  Check,
  Boxes,
  Columns2,
  Repeat2,
  Settings2,
  Workflow,
  X,
  PenLine,
  CheckCircle2,
} from 'lucide-react'
import { type Spec, playLoop, actor, labels, goal, environment, soundtrack, diff } from '../core/spec.ts'
import { configureAuto, ticket, defaults } from '../core/autopilot.ts'
import { goals } from '../core/evaluate.ts'
import { featuredVersions } from '../core/production.ts'
import { refName, shortName, lookup } from '../core/project.ts'
import { witness } from '../core/route.ts'
import { pitch } from '../core/branches.ts'
import { start, floorY } from '../core/play.ts'
import { flightRing } from '../core/orbit.ts'
import { drawHero } from '../runtime/pixels.ts'
import { urlFor, spaceBack } from '../runtime/art.ts'
import { useStudio } from '../studio.tsx'
import { Btn, IconBtn, outside } from '../components/ui.tsx'
import { SceneStill } from '../components/Workbench.tsx'
import { ZoomSwitch, moveTo } from './Transport.tsx'
import { type Scope, ProjectRules, ProjectPair, ProjectEvolution } from './ProjectLab.tsx'
import { Board } from './Board.tsx'
import { nodeIcon, modeIcon } from './context.tsx'
import { type NodeId, type Mode, modes, team, nodeTitle } from './flow.ts'

function Model({ s }: { s: Spec }) {
  const g = useMemo(() => start(s), [s])
  function diagram() {
    if (g.region) {
      const n = 280 / (s.length * 34 + 44)
      if (s.mission === 'flight') {
        const rings = g.region.areas.map((r, i) => {
          const t = flightRing(g, i)
          return { x: 18 + t.y * n, y: 84 + r.end * 9, r: t.radius * 5 }
        })
        return (
          <>
            <polyline
              points={'12,84 ' + rings.map(r => r.x + ',' + r.y).join(' ') + ' 300,84'}
              fill="none"
              stroke="#8174b2"
              strokeDasharray="5 4"
              strokeWidth="2.4"
            />
            {rings.map((r, i) => (
              <ellipse
                rx={r.r * 0.55}
                ry={r.r}
                cx={r.x}
                cy={r.y}
                key={i}
                fill="#ffffff88"
                stroke="#7864c4"
                strokeWidth="4"
              />
            ))}
          </>
        )
      }
      return (
        <>
          {g.region.decks.map(d => (
            <g key={d.id} transform={'translate(' + (16 + (d.y + 9) * n) + ' ' + (84 + d.x * 5.4) + ')'}>
              <rect
                x={(-d.d * n) / 2}
                y={-d.w * 2.7}
                width={d.d * n}
                height={d.w * 5.4}
                rx="2"
                fill={d.kind === 'detour' ? '#b9b4dc' : '#bbc5d5'}
                stroke="#7c8ca6"
              />
              {d.kind === 'hub' && <circle r="6" fill="#fff" stroke="#7564b6" strokeWidth="3" />}
            </g>
          ))}
        </>
      )
    }
    if (s.kind === 'jump') {
      const x = (p: number) => 12 + (p + 210) / ((g.islands.at(-1)!.x + 550) / 293)
      return g.islands.map((r, i) => (
        <g key={i} transform={'translate(' + x(r.x) + ' ' + (95 + (floorY(g, i) - 330) * 0.53) + ')'}>
          <rect rx="3" width={x(r.x + r.w) - x(r.x)} height="19" fill="#afbed3" stroke="#879bb4" />
          <rect rx="2" width={x(r.x + r.w) - x(r.x)} height="5" fill="white" />
          {i > 0 && <circle cx="6" cy="-17" r="5" fill="#8172c8" />}
        </g>
      ))
    }
    if (s.kind === 'grow') {
      const days = g.days.slice(0, s.length),
        w = 282 / days.length
      return days.map((d, i) => (
        <g key={i} transform={'translate(' + (18 + i * w) + ' 136)'}>
          <rect
            width={w * 0.76}
            height={d.price * 12}
            y={-d.price * 12}
            rx="3"
            fill={d.rain ? '#7262ba' : '#9daec9'}
          />
          <text x={w * 0.38} y={-d.price * 12 - 11} textAnchor="middle" fill="#566689" fontSize="14">
            {d.price}
          </text>
        </g>
      ))
    }
    const pts = g.road
      .map((d, i) => ((i + 1) * 280) / g.road.length + 16 + ',' + (85 + d.curve * 38))
      .join(' ')
    return (
      <>
        {['#acbacf', '#e9eff6', '#887abd'].map((v, i) => (
          <polyline
            key={i}
            points={'16,86 ' + pts}
            stroke={v}
            strokeWidth={[33, 25, 3][i]}
            strokeLinejoin="round"
            fill="none"
            strokeDasharray={i === 2 ? '5 5' : undefined}
          />
        ))}
      </>
    )
  }
  return (
    <svg className="fl-plan-draw" role="img" aria-label="按当前关卡数据绘制的结构图" viewBox="0 0 320 180">
      {diagram()}
    </svg>
  )
}
function Figure({ s }: { s: Spec }) {
  const c = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    if (c.current) {
      const pen = c.current.getContext('2d')
      if (pen) {
        pen.clearRect(0, 0, 400, 225)
        ;[77, 200, 323].forEach((x, i) => drawHero(pen, s, x, 181 - i * 6, i * 7, 1, !!i, i === 2, 5))
      }
    }
  }, [s])
  return s.kind === 'space' ? (
    <img src={urlFor(s.mission === 'flight' ? 'hull' : 'pilot')} alt={actor(s)} draggable={false} />
  ) : (
    <canvas ref={c} width={400} height={225} role="img" aria-label={actor(s) + '动作'} />
  )
}
const words = {
  auto: '自动复验主版本，根据结果采纳或回退。',
  director: '对比不同版本，决定主版本与下一轮方向。',
  pro: '直接进入机制、参数与视听编辑，按项锁定。',
}
export function ProjectGraph() {
  const ui = useStudio()
  const { p, s, w, v, diagram, open, openParallel, patch, job, select } = ui
  const mode: Mode = p.auto?.enabled ? 'auto' : p.diagram?.mode || 'director'
  const I = modeIcon[mode]
  const [pop, set] = useState(false)
  const [active, pick] = useState<NodeId>()
  const host = outside<HTMLDivElement>(pop, () => set(false))
  const [zoom, view] = useState(() => new URLSearchParams(location.search).get('focus') === 'loop')
  const [shared, show] = useState(false)
  const [scene, change] = useState(0)
  const focus = (on: boolean) => {
    pick(undefined)
    view(on)
    try {
      const url = new URL(location.href)
      if (on) url.searchParams.set('focus', 'loop')
      else url.searchParams.delete('focus')
      history.replaceState(null, '', url)
    } catch {}
  }
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (
        !zoom ||
        active ||
        pop ||
        ui.modal ||
        ui.parallel ||
        event.key !== 'Escape' ||
        (event.target as Element)?.closest('input,textarea,select')
      )
        return
      focus(false)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  })
  const frames = featuredVersions(p).slice(0, 3)
  const scope: Scope = {
    frames,
    zoom,
    focus,
    mode,
    shared,
    show,
    scene,
    change: n => {
      change(n)
      if (window.innerWidth < 700) requestAnimationFrame(() => moveTo('test'))
    },
    edit: () => inspect('loop'),
    frozen: !!active || !!pop || !!ui.modal || ui.parallel || ui.navOpen,
  }
  const proof = useMemo(() => witness(s).proof, [s])
  const current = lookup(p, p.head)!
  const a = p.auto,
    plan = p.diagram,
    score = goals[defaults(p).goal]
  const mapTag =
    s.kind === 'jump'
      ? s.length + ' 座浮岛'
      : s.kind === 'space'
        ? s.length + (s.mission === 'flight' ? ' 个引力环' : ' 个区段')
        : s.kind === 'rally'
          ? s.length + ' 圈 · 转向预览'
          : s.length + ' 天 · 日价格'
  const roles = {
    ...nodeTitle,
    map: s.kind === 'grow' ? '交易日程' : s.kind === 'rally' ? '赛道白模' : '关卡白模',
    actor: s.mission === 'flight' ? '飞船设定' : '角色设定',
  }
  function choose(k: Mode) {
    if (k !== mode)
      patch(x => {
        const base = k === 'auto' ? configureAuto(x, true) : mode === 'auto' ? configureAuto(x, false) : x
        return {
          ...base,
          diagram: {
            ...x.diagram,
            positions: x.diagram?.positions || {},
            mode: k === 'pro' ? 'pro' : 'director',
          },
        }
      })
    set(false)
  }
  function inspect(id: NodeId) {
    if (id === 'test') {
      openParallel()
      return
    }
    if (mode === 'pro' && id !== 'build') {
      diagram(false, id)
      return
    }
    pick(id)
  }
  function card(id: NodeId) {
    if (id === 'loop') return <ProjectRules scope={scope} />
    if (id === 'test') return <ProjectPair scope={scope} />
    const Icon = nodeIcon[id]
    const title = (
      <div className="fl-node-top">
        <Icon />
        <b>{roles[id]}</b>
        <div className="fl-flex" />
        <small className="fl-by">{team[id]}</small>
        {id !== 'idea' && (
          <span className="fl-done">
            <Check />
          </span>
        )}
      </div>
    )
    if (id === 'idea')
      return (
        <div className="fl-idea">
          {title}
          <div className="fl-idea-copy">
            <b>{p.name}</b>
            <p>{p.brief}</p>
          </div>
          <div className="fl-idea-end">
            <span>{score}</span>
            <PenLine />
          </div>
        </div>
      )
    if (id === 'build')
      return (
        <>
          {title}
          <div className="fl-composite">
            <SceneStill s={s} width={800} label="当前版本实机预览" />
          </div>
          <div className="fl-build-bottom">
            <div>
              <b>{shortName(v)}</b>
              <span>{v.id === p.head ? '主版本' : '预览'}</span>
            </div>
            <Btn icon={<Play fill="currentColor" />} kind="primary" onClick={() => diagram(false, 'build')}>
              试玩
            </Btn>
          </div>
        </>
      )
    const caption = {
      map: mapTag,
      art: s.art ? '导入的背景' : environment(s),
      actor: s.mission === 'flight' ? '飞船 · ' + actor(s) : actor(s),
    }[id]
    return (
      <>
        {title}
        <div className="fl-thumb">
          {id === 'art' ? (
            <img
              src={urlFor(s.art || (s.kind === 'space' ? spaceBack(s) : s.theme), w.library)}
              alt={caption}
              draggable={false}
            />
          ) : id === 'actor' ? (
            <Figure s={s} />
          ) : (
            <Model s={s} />
          )}
        </div>
        <div className="fl-caption">
          <span>{caption}</span>
          <ChevronRight />
        </div>
      </>
    )
  }
  return (
    <main className="fl-studio fl-shell fl-legacy">
      <div className="fl-main">
        <Board
          lab={{
            focus: zoom,
            busy: !!ticket(p),
            content: <ProjectEvolution scope={scope} />,
            open: () => (zoom ? open('auto') : focus(true)),
          }}
          positions={plan?.positions || {}}
          compactPositions={plan?.compact}
          change={(pos, compact) =>
            patch(x => ({
              ...x,
              diagram: {
                mode: 'director',
                positions: {},
                ...x.diagram,
                ...(compact ? { compact: pos } : { positions: pos }),
              },
            }))
          }
          active={active}
          select={inspect}
          render={card}
          live={ticket(p) ? 'test' : undefined}
          close={() => pick(undefined)}
          controls={
            <>
              <div className="fl-stage-label">
                <Btn icon={<ArrowLeft />} aria-label="返回编辑器" onClick={() => diagram(false)}>
                  <span>返回编辑器</span>
                </Btn>
                <i />
                <span>
                  <Workflow />
                  连线画布
                </span>
              </div>
              <ZoomSwitch zoom={zoom} focus={focus} />
              <div className="fl-hud-controls">
                <select aria-label="切换画布版本" value={v.id} onChange={e => select(e.target.value)}>
                  {p.versions.map(x => (
                    <option key={x.id} value={x.id}>
                      {shortName(x)}
                    </option>
                  ))}
                </select>
                <div className="fl-modewrap" ref={host}>
                  <button className="fl-mode" aria-expanded={pop} onClick={() => set(!pop)}>
                    <I />
                    {modes[mode]}
                    <ChevronDown />
                  </button>
                  {pop && (
                    <div className="fl-popup fl-modes">
                      {(Object.keys(modes) as Mode[]).map(k => {
                        const Item = modeIcon[k]
                        return (
                          <button key={k} onClick={() => choose(k)} aria-pressed={mode === k}>
                            <Item />
                            <span>
                              <b>{modes[k]}</b>
                              <small>{words[k]}</small>
                            </span>
                            {mode === k && <Check />}
                          </button>
                        )
                      })}
                      <button
                        onClick={() => {
                          set(false)
                          open('auto')
                        }}
                      >
                        <Settings2 />
                        自动优化设置
                      </button>
                    </div>
                  )}
                </div>
                <Btn
                  kind={mode === 'director' ? 'primary' : 'normal'}
                  className="fl-legacy-run"
                  icon={mode === 'director' ? <Columns2 /> : mode === 'pro' ? <Boxes /> : <Repeat2 />}
                  onClick={() =>
                    mode === 'director'
                      ? openParallel()
                      : mode === 'pro'
                        ? diagram(false, 'loop')
                        : open('auto')
                  }
                >
                  {mode === 'director' ? '平行选版' : mode === 'pro' ? '编辑设计' : '优化设置'}
                </Btn>
              </div>
              <div className="lc-jump" role="group" aria-label="画布定位">
                <button onClick={() => moveTo('loop')}>玩法设计</button>
                <button onClick={() => moveTo('test')}>平行推演</button>
                <button onClick={() => moveTo('evolve')}>自动进化</button>
              </div>
            </>
          }
          feedback={a?.cycles ? 'RSI 反馈 · 已完成 ' + a.cycles + ' 批' : 'RSI 反馈至玩法'}
          openFeedback={() => (zoom ? inspect('loop') : focus(true))}
          foot={
            <>
              <button className="fl-model" onClick={() => ui.canvas()}>
                <Workflow />
                渡铃创作台
              </button>
              <button className="fl-status" onClick={() => open('auto')}>
                {job?.detail || modes[mode] + ' · ' + labels[s.kind]}
              </button>
            </>
          }
        />
        {active && (
          <aside className="fl-inspect">
            <header>
              <Workflow />
              <h2>{roles[active]}</h2>
              <IconBtn label="关闭检查器" onClick={() => pick(undefined)}>
                <X />
              </IconBtn>
            </header>
            <div className="fl-scroll">
              <div className="fl-lead">
                <b>
                  {team[active]} · {refName(v)}
                </b>
                <p>{goal(s)}</p>
              </div>
              {active === 'idea' ? (
                <>
                  <b>{p.name}</b>
                  <p>{p.brief}</p>
                  <b>受众</b>
                  <p>{p.audience}</p>
                  <b>体验目标</b>
                  <p>{p.intent}</p>
                  <Btn onClick={() => open('info')}>编辑项目简报</Btn>
                </>
              ) : active === 'loop' ? (
                <>
                  <b>{pitch(s).verb}</b>
                  <p>{playLoop(s).join(' → ')}</p>
                  <b>设计假设</b>
                  <p>{v.hypothesis}</p>
                  <b>主要风险</b>
                  <p>{v.risk}</p>
                </>
              ) : active === 'map' ? (
                <>
                  <div className="fl-map-canvas">
                    <Model s={s} />
                  </div>
                  <b>{mapTag}</b>
                  <p>{proof ? '当前种子有完整通关路线。' : '三组脚本都没有抵达终点，建议试走。'}</p>
                </>
              ) : active === 'build' ? (
                <>
                  <div className="fl-map-canvas">
                    <SceneStill s={s} width={620} />
                  </div>
                  <b>{shortName(v)}</b>
                  <p>{v.note}</p>
                  <p>
                    {p.active === p.head
                      ? '这是主版本。'
                      : diff(current.spec, s).join('，') || '与主版本使用相同规则。'}
                  </p>
                  {mode === 'director' && p.active !== p.head && (
                    <Btn icon={<CheckCircle2 />} onClick={() => ui.main(p.active)}>
                      设为主版本
                    </Btn>
                  )}
                  <Btn icon={<Columns2 />} onClick={openParallel}>
                    平行试玩
                  </Btn>
                </>
              ) : (
                <>
                  <div className="fl-map-canvas">
                    {active === 'actor' ? (
                      <Figure s={s} />
                    ) : (
                      <img
                        src={urlFor(s.art || (s.kind === 'space' ? spaceBack(s) : s.theme), w.library)}
                        alt="当前背景"
                      />
                    )}
                  </div>
                  <b>{actor(s)}</b>
                  <p>
                    {environment(s)} · {soundtrack(s)}
                  </p>
                </>
              )}
              {mode === 'auto' && (
                <p>
                  {words.auto} 本轮针对 {refName(current)}。
                </p>
              )}
            </div>
            <footer>
              <Btn kind="primary" onClick={() => diagram(false, active)}>
                {active === 'build' ? '进入试玩' : active === 'idea' ? '和制作人讨论' : '打开设计编辑器'}
              </Btn>
            </footer>
          </aside>
        )}
      </div>
    </main>
  )
}
