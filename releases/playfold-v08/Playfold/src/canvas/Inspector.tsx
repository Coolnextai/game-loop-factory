import { toggleLock } from './flow.ts'
import { useState, useRef, useEffect, useMemo, type PointerEvent as PE } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Play,
  Box,
  Unlock,
  LockKeyhole,
  RotateCcw,
  Repeat2,
  ArrowUpRight,
  ArrowLeft,
  AudioLines,
  X,
  Check,
  Layers3,
  Clapperboard,
  OctagonPause,
  Sparkles,
} from 'lucide-react'
import { Btn, IconBtn, message } from '../components/ui.tsx'
import { useStudio } from '../studio.tsx'
import {
  type Spec,
  type Route,
  signature,
  areaNames,
  chord,
  choices,
  limits,
  names,
  playStyle,
  W,
  H,
} from '../bell/rules.ts'
import { Still } from '../bell/Player.tsx'
import { practice, clock } from '../bell/game.ts'
import { cue } from '../bell/pilot.ts'
import { Chimes } from '../bell/sound.ts'
import { asset, sky, portrait } from '../bell/art.ts'
import { aims, goalDetail, type Aim } from '../bell/review.ts'
import { nodeIcon, useLine } from './context.tsx'
import {
  fields,
  type NodeId,
  team,
  nodeTitle,
  duty,
  inputs,
  needsVote,
  waitingFor,
  sign,
  begin,
  halt,
  editBook,
  nodeOrder,
  stamp,
  statusOf,
  setMode,
  appliedLabel,
  detail,
  validReview,
} from './flow.ts'
import { interpret } from './brief.ts'

type Field = keyof Spec
type Set = (p: Partial<Spec>) => void
function Lock({ field }: { field: Field }) {
  const { b, edit } = useLine()
  if (b.mode !== 'pro') return null
  const locked = b.locks.includes(field)
  return (
    <IconBtn
      label={(locked ? '解锁' : '锁定') + names[field]}
      aria-pressed={locked}
      disabled={!!b.job}
      onClick={() => edit(v => toggleLock(v, field))}
    >
      {locked ? <LockKeyhole /> : <Unlock />}
    </IconBtn>
  )
}
function NumberField({ name, write }: { name: keyof typeof limits; write: Set }) {
  const { b } = useLine(),
    [min, max, step, label, unit] = limits[name]
  const [pending, show] = useState<number>()
  const n = pending ?? b.draft[name]
  return (
    <div className="fl-slider">
      <div>
        <b>{label}</b>
        <output>
          {n} {unit}
          {unit === '帧' ? ' · ' + (n / 60).toFixed(2) + ' 秒' : ''}
        </output>
        <Lock field={name} />
      </div>
      <input
        type="range"
        aria-label={label}
        value={n}
        min={min}
        max={max}
        step={step}
        disabled={b.locks.includes(name) || !!b.job}
        onChange={e => {
          show(+e.currentTarget.value)
        }}
        onBlur={e => {
          if (pending !== undefined) {
            write({ [name]: +e.currentTarget.value })
            show(undefined)
          }
        }}
        onPointerUp={e => {
          write({ [name]: +e.currentTarget.value })
          show(undefined)
        }}
        onKeyUp={e => {
          if (pending !== undefined) {
            write({ [name]: +e.currentTarget.value })
            show(undefined)
          }
        }}
      />
    </div>
  )
}
function Option({ name, write }: { name: keyof typeof choices; write: Set }) {
  const { b } = useLine()
  const s = b.draft
  return (
    <>
      <div className="fl-subhead">
        <b>{names[name]}</b>
        <Lock field={name} />
      </div>
      <div className={'fl-options fl-' + name}>
        {Object.entries(choices[name]).map(([v, label]) => (
          <button
            key={v}
            disabled={b.locks.includes(name) || !!b.job}
            aria-pressed={s[name] === v}
            onClick={() => write({ [name]: v })}
          >
            {name === 'actor' && <img src={asset(portrait(v as Spec['actor']))} alt="" />}
            {name === 'landscape' && <img src={asset(sky(v as Spec['landscape']))} alt="" />}
            <span>
              <b>{label}</b>
              {s[name] === v && <Check />}
            </span>
          </button>
        ))}
      </div>
    </>
  )
}
export function AimPick({
  goal,
  set,
  disabled = false,
}: {
  goal: Aim
  set: (a: Aim) => void
  disabled?: boolean
}) {
  return (
    <div className="fl-aim">
      <div className="fl-options">
        {(Object.keys(aims) as Aim[]).map(a => (
          <button key={a} disabled={disabled} aria-pressed={goal === a} onClick={() => set(a)}>
            <span>{aims[a]}</span>
          </button>
        ))}
      </div>
      <p>{goalDetail[goal]}</p>
    </div>
  )
}
function Brief() {
  const { b, edit, dialog } = useLine()
  const { settings, toast } = useStudio()
  const [v, change] = useState(b.brief),
    [name, rename] = useState(b.title),
    [aud, group] = useState(b.audience)
  const active = useRef<AbortController | null>(null)
  const [loading, wait] = useState(false)
  useEffect(
    () => () => {
      active.current?.abort()
    },
    [],
  )
  const apply = async () => {
    const c = new AbortController()
    active.current = c
    wait(true)
    try {
      const data = await interpret({ ...b, audience: aud.trim() || b.audience }, v.trim(), settings, c.signal)
      if (c.signal.aborted) return
      edit(old => {
        const next = editBook(old, { ...data, title: name.trim() }, 'idea')
        return b.mode === 'auto' ? begin(next) : next
      })
      group(data.audience)
      if (!data.unmet.length)
        toast(b.mode === 'auto' ? '简报已更新，开始全自动制作。' : '简报已写入当前设计。')
    } catch (e) {
      if (!c.signal.aborted) toast(message(e))
    } finally {
      wait(false)
      active.current = null
    }
  }
  return (
    <div className="fl-fields">
      <label>
        项目名称
        <input maxLength={38} value={name} disabled={loading} onChange={e => rename(e.target.value)} />
      </label>
      <label>
        创作简报
        <textarea
          rows={4}
          maxLength={600}
          disabled={loading}
          value={v}
          onChange={e => change(e.target.value)}
        />
      </label>
      <label>
        目标玩家
        <input maxLength={180} value={aud} onChange={e => group(e.target.value)} disabled={loading} />
      </label>
      <b>优先体验</b>
      <AimPick
        goal={b.goal}
        disabled={!!b.job || loading}
        set={goal => edit(f => editBook(f, { goal }, 'idea'))}
      />
      <Btn
        disabled={!!b.job || !v.trim() || !name.trim()}
        loading={loading}
        icon={<Sparkles />}
        kind="tint"
        onClick={apply}
      >
        {settings.model === 'astra' ? '用 Astra 解析并应用' : '应用简报'}
        {b.mode === 'auto' ? '并制作' : ''}
      </Btn>
      {loading && (
        <Btn
          kind="ghost"
          onClick={() => {
            active.current?.abort()
            wait(false)
          }}
        >
          取消请求
        </Btn>
      )}
      <button className="fl-link" onClick={() => dialog('settings')}>
        {appliedLabel(b)} · 切换方案来源 <ChevronRight />
      </button>
      {b.sourceNote && <p className="fl-explain">{b.sourceNote}</p>}
      {b.unmet?.map((t, i) => (
        <p key={i} className="fl-warn">
          {t}
        </p>
      ))}
      {settings.model === 'local' && (
        <p>本地规则能识别场景、主角、收弦方式和难度。例如“黑发男主，在月夜的长桥上自由收弦”。</p>
      )}
    </div>
  )
}
function Core({ write }: { write: Set }) {
  const { b, play, inspect, goto, scope } = useLine()
  const s = b.draft
  return (
    <>
      <div className="fl-subhead">
        <b>核心循环</b>
        <span>一次换招</span>
      </div>
      <div className="fl-looptext">
        {[
          ['留影', '按 J 冲刺，分身固定在起点。'],
          ['拉弦', '移动或跳跃，让弦线穿过同组的铃。'],
          ['收弦', 'K 向前，J 回身。落点决定下一组的起手方式。'],
          ['积攒共鸣', '交替出招多攒一格。两格可静潮，攒满四格自动回复。过门最多带走两格。'],
          [
            '鲸鸣',
            '终章第 2 和第 4 组白铃会改变下一乐章。J 回身，接下来的两组铃不再漂移。K 拨弦，铃继续移动，第一波潮声晚 1 秒。',
          ],
          ...(s.counter
            ? [
                [
                  '借潮',
                  '现在收弦可以稳过。等预警最后 ' +
                    (s.counter / 60).toFixed(2) +
                    ' 秒再收弦，能消去这波潮声、多攒一格和获得 300 分。',
                ],
              ]
            : []),
        ].map(([a, t], i) => (
          <div key={a}>
            <i>{i + 1}</i>
            <span>
              <b>{a}</b>
              <p>{t}</p>
            </span>
          </div>
        ))}
      </div>
      {b.mode !== 'auto' && <Option name="voice" write={write} />}
      <p>{playStyle[s.voice]}</p>
      {b.mode === 'pro' ? (
        <>
          <div className="fl-subhead">
            <b>手感与难度</b>
            <span>60 帧 / 秒</span>
          </div>
          {(['stay', 'dash', 'radius', 'warning', 'counter', 'pulse', 'health'] as const).map(k => (
            <NumberField key={k} name={k} write={write} />
          ))}
        </>
      ) : (
        <button className="fl-link" onClick={() => inspect('map')}>
          看关卡如何训练这套动作
          <ArrowRight />
        </button>
      )}
      <Btn kind="tint" icon={<Repeat2 />} onClick={() => scope.change(true)}>
        在画布上推演玩法
      </Btn>
      <Btn icon={<ArrowUpRight />} onClick={() => goto('decision')}>
        同一局换一键，比较两种落点
      </Btn>
      <Btn icon={<Play />} onClick={() => play()}>
        自己试一次
      </Btn>
    </>
  )
}
function Whitebox({ write }: { write: Set }) {
  const { b, play } = useLine()
  const [stage, go] = useState(1),
    [line, choose] = useState(1),
    [route, branch] = useState<Route>('garden')
  const [drag, set] = useState<{ x: number; y: number }>()
  const pointer = useRef<{ x: number; y: number; a: number; b: number } | undefined>(undefined)
  const pro = b.mode === 'pro',
    disabled = !pro || b.locks.includes('notes') || !!b.job
  const match = (n: Spec['notes'][number]) =>
    n.stage === stage && n.line === line && (stage !== 2 || (n.route ?? 'garden') === route)
  const placed = b.draft.notes.find(match)
  const prefix = useMemo(() => cue(b.draft, route, stage, line), [signature(b.draft), route, stage, line])
  const dx = drag?.x ?? placed?.dx ?? 0,
    dy = drag?.y ?? placed?.dy ?? 0
  const result = (x: number, y: number) => {
    const notes = b.draft.notes.filter(n => !match(n))
    if (x || y) notes.push({ stage, line, dx: x, dy: y, ...(stage === 2 ? { route } : {}) })
    return notes.sort(
      (a, b) =>
        a.stage - b.stage || a.line - b.line || Number(a.route === 'canal') - Number(b.route === 'canal'),
    )
  }
  const g = useMemo(() => {
    const s = { ...b.draft, notes: result(dx, dy) }
    const g = practice(s, stage, route)
    g.step = line
    g.local = 0
    const f = g.zone.phrases[line]
    g.x = f.start.x
    g.y = f.start.y
    g.face = f.end.x >= f.start.x ? 1 : -1
    g.spots = chord(f, 0, g.seed)
    return g
  }, [signature(b.draft), stage, line, dx, dy, route])
  const moving = (e: PE<HTMLDivElement>) => {
    const p = pointer.current
    if (!p || disabled) return
    const bounds = e.currentTarget.getBoundingClientRect()
    set({
      x: Math.max(-85, Math.min(85, p.a + Math.round(((e.clientX - p.x) * W) / bounds.width))),
      y: Math.max(-78, Math.min(78, p.b + Math.round(((e.clientY - p.y) * H) / bounds.height))),
    })
  }
  const setOffset = (x: number, y: number) => write({ notes: result(x, y) })
  return (
    <>
      <div className="fl-subhead">
        <b>
          第 {stage + 1} 段 · {g.zone.name}
        </b>
        <span>{g.zone.place}</span>
      </div>
      <div
        className={'fl-map-canvas' + (disabled ? '' : ' draggable')}
        onPointerDown={e => {
          if (disabled) return
          e.currentTarget.setPointerCapture(e.pointerId)
          pointer.current = { x: e.clientX, y: e.clientY, a: dx, b: dy }
        }}
        onPointerMove={moving}
        onPointerUp={() => {
          if (!disabled && pointer.current && drag) setOffset(dx, dy)
          pointer.current = undefined
          set(undefined)
        }}
        onPointerCancel={() => {
          pointer.current = undefined
          set(undefined)
        }}
      >
        <Still spec={g.spec} frame={g} box guide />
      </div>
      <div className="fl-chapters">
        {areaNames.map((_, i) => (
          <button
            key={i}
            aria-pressed={stage === i}
            onClick={() => {
              go(i)
              choose(0)
            }}
          >
            {i + 1}
          </button>
        ))}
      </div>
      {(stage === 2 || stage === 5) && (
        <div className="fl-options">
          {(['garden', 'canal'] as const).map(r => (
            <button key={r} aria-pressed={r === route} onClick={() => branch(r)}>
              <span>{r === 'garden' ? '上行 · 落花庭' : '下行 · 夜航渠'}</span>
            </button>
          ))}
        </div>
      )}
      <label className="fl-select">
        乐句
        <select value={line} onChange={e => choose(+e.target.value)}>
          {g.zone.phrases.map((f, i) => (
            <option key={i} value={i}>
              第 {i + 1} 组 · {f.count} 枚铃
            </option>
          ))}
        </select>
      </label>
      <p>
        {stage === 2
          ? route === 'garden'
            ? '上行花庭考验斜弦。调整这条路线的铃位不会改动下行。'
            : '下行夜航强调反向拉弦与节奏。两条分支各有一套铃位。'
          : lessons[stage]}
      </p>
      {pro && (
        <>
          <div className="fl-subhead">
            <b>拖动白模调整整组铃位</b>
            <Lock field="notes" />
          </div>
          {(['横向', '纵向'] as const).map((k, i) => (
            <label key={i} className="fl-nudge">
              {k}
              <input
                type="range"
                aria-label={k + '位移'}
                disabled={disabled}
                value={i ? dy : dx}
                min={i ? -78 : -85}
                max={i ? 78 : 85}
                onChange={e =>
                  i ? setOffset(dx, +e.currentTarget.value) : setOffset(+e.currentTarget.value, dy)
                }
              />
              <span>{i ? dy : dx} px</span>
            </label>
          ))}
          <button className="fl-link" disabled={disabled || !placed} onClick={() => setOffset(0, 0)}>
            <RotateCcw />
            复位这组铃
          </button>
        </>
      )}
      {b.mode !== 'auto' && <Option name="layout" write={write} />}
      {prefix ? (
        <>
          <Btn icon={<Box />} onClick={() => play({ box: true, from: prefix, practice: true })}>
            从第 {line + 1} 组试走白模
          </Btn>
          <p>从完整回放 {clock(prefix.trace.length)} 处接管。按 B 切成实机，沿用同一组碰撞和判定。</p>
        </>
      ) : (
        <>
          <div className="fl-warn">当前路线暂未取得通关回放，仍可试走。</div>
          <Btn icon={<Box />} onClick={() => play({ stage, box: true, route, practice: true })}>
            从这段试走白模
          </Btn>
        </>
      )}
    </>
  )
}
const lessons = [
  '从一枚铃过渡到两枚，第二次冲刺后需要继续移动。',
  '学会回身，再跨越高低差拉出斜弦。',
  '画布预览上行花庭。实机也可以选择更重视节奏的下行夜航。',
  '高台与移动铃叠加，提前留好安全退路。',
  '在上下两层之间切换，避免冲过落脚点。',
  '第二组和第四组白铃决定下一乐章。回身定铃，拨弦缓潮。最后两组要合拍收弦。',
]
function Assembly({ write }: { write: Set }) {
  const { b, play } = useLine()
  const [box, set] = useState(false)
  const music = useRef<Chimes | null>(null)
  useEffect(() => () => music.current?.dispose(), [])
  const preview = () => {
    const c = music.current ?? new Chimes()
    music.current = c
    if (!c.start()) return
    for (let i = 0; i < 7; i++)
      c.note(
        [0, 4, 7, 9, 7, 4, 12][i] + (b.draft.melody === 'bells' ? 12 : 0),
        1.25,
        0.1,
        i * 0.21,
        b.draft.melody === 'bells' ? 'sine' : 'triangle',
      )
  }
  return (
    <>
      <div className="fl-subhead">
        <b>同帧检查</b>
        <button className="fl-link" onClick={() => set(!box)}>
          {box ? '查看实机' : '查看白模'}
          <Repeat2 />
        </button>
      </div>
      <Still spec={b.draft} stage={1} time={187} box={box} />
      <p>白模和实机共享碰撞、铃位和回放输入。按 B 可在试玩时切换，当前进度不变。</p>
      {b.mode !== 'auto' && <Option name="melody" write={write} />}
      <button className="fl-link" onClick={preview}>
        <AudioLines />
        试听 · {choices.melody[b.draft.melody]}
      </button>
      <Btn icon={<Play />} onClick={() => play({ box })}>
        进入试玩
      </Btn>
      {b.versions[0]?.proof && signature(b.versions[0].spec) === signature(b.draft) && (
        <>
          <div className="fl-subhead">
            <b>双路线通关验证</b>
            <span>无重试</span>
          </div>
          {[b.versions[0].proof, b.versions[0].proof.canal].map((r, i) => (
            <button key={r.seed} className="fl-link" onClick={() => play({ seed: r.seed, box, demo: true })}>
              <Play />
              {i === 0 ? '上行花庭' : '下行夜航'} · {clock(r.frames)} · {r.hash}
            </button>
          ))}
        </>
      )}
    </>
  )
}
export function Inspector({ id }: { id: NodeId }) {
  const { b, edit, inspect, live, run, play, goto, dialog, scope } = useLine()
  const pro = b.mode === 'pro',
    auto = b.mode === 'auto',
    I = nodeIcon[id]
  const waiting = waitingFor(b, id)
  const approve = needsVote(b, id)
  const [previous, keep] = useState<Spec>()
  const write: Set = patch => {
    if (b.job || auto) return
    keep(b.draft)
    edit(old => editBook(old, { draft: patch }, id))
  }
  const unbuilt = nodeOrder.filter(k => b.stamps[k] && stamp(b, k) !== b.stamps[k])
  const prior = b.reviews[0]
  const snap = validReview(b, prior)
  const state = statusOf(b, id, live)
  const image = id === 'art' || id === 'actor'
  return (
    <aside className="fl-inspect" aria-label={nodeTitle[id] + '检查器'}>
      <header>
        <I />
        <h2>{nodeTitle[id]}</h2>
        <span>{state}</span>
        <IconBtn label="关闭检查器" onClick={() => inspect()}>
          <X />
        </IconBtn>
      </header>
      <div className="fl-scroll">
        <div className="fl-lead">
          <b>{team[id]}</b>
          <p>{duty[id]}</p>
        </div>
        {scope.preview && (
          <p className="fl-note">画布正在{scope.preview}。这里显示当前项目的设计。编辑会退出预览。</p>
        )}
        {b.error && <div className="fl-warn">{b.error}</div>}
        {auto && id !== 'idea' && (
          <p className="fl-auto-note">
            全自动托管中。要指定方案或微调参数，可切换模式。
            <button className="fl-link" onClick={() => dialog('modes')}>
              比较模式 <ChevronRight />
            </button>
          </p>
        )}
        {id === 'idea' ? (
          <Brief />
        ) : id === 'loop' ? (
          <Core write={write} />
        ) : id === 'map' ? (
          <Whitebox write={write} />
        ) : image ? (
          <>
            <img
              className="fl-inspector-image"
              alt={detail(b, id)}
              src={asset(id === 'art' ? sky(b.draft.landscape) : portrait(b.draft.actor))}
            />
            {auto ? (
              <b>{detail(b, id)}</b>
            ) : (
              <Option name={id === 'art' ? 'landscape' : 'actor'} write={write} />
            )}
            {id === 'actor' ? (
              <>
                <div className="fl-subhead">
                  <b>动作设定</b>
                  <span>6 个姿态 · 6 帧跑动</span>
                </div>
                <img
                  className="fl-pose-grid"
                  src={asset(b.draft.actor === 'courier' ? 'bellposes' : 'bellwposes')}
                  alt="站立、准备、上升、落下、冲刺、拨弦"
                />
                {pro && (
                  <img
                    className="fl-pose-grid"
                    src={asset(b.draft.actor === 'courier' ? 'bellrun' : 'bellwrun')}
                    alt="跑动图集"
                  />
                )}
                <p>更换主角会一同替换立绘、头像和动作图集。两位角色使用相同的碰撞尺寸。</p>
              </>
            ) : (
              <>
                <p>控制旅途的起始场景。沿途随剧情过渡到暮色与月下鲸海。动态层、角色和潮声独立渲染。</p>
                <button className="fl-link" onClick={() => inspect('actor')}>
                  下一步 · 角色设定 <ArrowRight />
                </button>
              </>
            )}
            <Btn icon={<Play />} onClick={() => play()}>
              看实机效果
            </Btn>
          </>
        ) : id === 'build' ? (
          <Assembly write={write} />
        ) : (
          <>
            <h3>{snap ? prior.tests + ' 局脚本试玩' : '准备平行试玩'}</h3>
            <p>{snap ? prior.reason : '使用相同的种子与玩家类型，在不同规则中通关、试错和寻找单招漏洞。'}</p>
            <p>脚本用于检验可玩性和失衡风险，是否好玩仍需真人体验。</p>
            <Btn kind="tint" icon={<Repeat2 />} onClick={() => scope.change(true)}>
              在画布上对照和选版
            </Btn>
            <Btn icon={<ArrowUpRight />} onClick={() => goto('parallel')}>
              打开平行试玩
            </Btn>
            <Btn kind="tint" icon={<Repeat2 />} onClick={() => goto('rsi')}>
              看 RSI 复验
            </Btn>
          </>
        )}
        {previous && signature(previous) !== signature(b.draft) && !b.job && (
          <button
            className="fl-link"
            onClick={() => {
              edit(f => editBook(f, { draft: previous }, id))
              keep(undefined)
            }}
          >
            <RotateCcw />
            撤回上次参数调整
          </button>
        )}
        {unbuilt.length > 0 && (
          <div className="fl-dirty">
            <b>需要更新</b>
            <p>{unbuilt.map(k => nodeTitle[k]).join(' → ')}</p>
          </div>
        )}
        {inputs[id].length > 0 && (
          <div className="fl-links">
            <span>输入</span>
            {inputs[id].map(k => (
              <button key={k} onClick={() => inspect(k)}>
                {nodeTitle[k]}
                <ChevronRight />
              </button>
            ))}
          </div>
        )}
        {fields[id].some(k => b.locks.includes(k)) && !pro && (
          <button className="fl-link" onClick={() => edit(v => setMode(v, 'pro'))}>
            已锁定部分参数 · 在专业模式解锁
          </button>
        )}
      </div>
      <footer>
        {b.job ? (
          <Btn kind="normal" onClick={() => edit(halt)} icon={<OctagonPause />}>
            暂停制作
          </Btn>
        ) : waiting.length ? (
          <Btn kind="tint" icon={<ArrowLeft />} onClick={() => inspect(waiting[0])}>
            先看{nodeTitle[waiting[0]]}
          </Btn>
        ) : approve ? (
          <Btn
            kind="primary"
            icon={<CheckCircle2 />}
            onClick={() => {
              inspect()
              edit(v => begin(sign(v, id)))
            }}
          >
            通过{nodeTitle[id]}并继续
          </Btn>
        ) : pro ? (
          <Btn kind="primary" icon={<Layers3 />} onClick={() => run('single', 'mechanic', id)}>
            单独构建{nodeTitle[id]}
          </Btn>
        ) : (
          <Btn
            kind="primary"
            icon={auto ? <Sparkles /> : <Clapperboard />}
            onClick={() => {
              inspect()
              run('produce', snap ? 'adaptive' : 'mechanic')
            }}
          >
            {auto ? '开始全自动制作' : unbuilt.length || !snap ? '更新并继续制作' : '重新评审'}
          </Btn>
        )}
      </footer>
    </aside>
  )
}
