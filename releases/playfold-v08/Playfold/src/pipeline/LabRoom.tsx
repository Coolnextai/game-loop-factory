import { VoyageRoom } from './VoyageRoom.tsx'
import { InputContrast } from './InputContrast.tsx'
import { hints } from './commonInput.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Columns2,
  FastForward,
  FlaskConical,
  Gamepad2,
  HeartPulse,
  Lightbulb,
  Lock,
  MessageCirclePlus,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Undo2,
  Unlock,
} from 'lucide-react'
import { Btn, message } from '../components/ui.tsx'
import { useStudio } from '../studio.tsx'
import {
  type Sigil,
  type Action,
  signature,
  goalText,
  actionText,
  whenWords,
  effectText,
  describe,
  transition,
  compile,
  packed,
  symbols,
  solves,
} from '../tide/sigil.ts'
import { orbit, arena, playStep, exhausted, startBoard, shown, outcome, nextStep } from '../tide/sigilPlay.ts'
import { drawBoard } from '../tide/sigilPaint.ts'
import { useAtlas } from '../tide/Film.tsx'
import { useWorkshop } from './context.tsx'
import {
  dialogue,
  generateLab,
  proposalInput,
  intention,
  letter,
  labIndex,
  labReport,
  prompts,
} from './producer.ts'
import { distance, investigate, stress } from './trial.ts'
import { writeEvent, block, complete, pending } from './line.ts'
import { withSigil } from '../tide/design.ts'
import { AirRoomView, LabSwitch } from './AirRoom.tsx'
import { ClauseBench } from './ClauseBench.tsx'
import { installLab } from './concepts.ts'
import { remember } from './links.ts'

import { LabHistory } from './LabHistory.tsx'
import { AimPanel, AimHint, type Explorer } from './AimPanel.tsx'
import { type Trait, challenges } from './experience.ts'
const ticks = () => performance.now() * 0.06
const inputs: Record<string, Action | 'undo' | 'reset'> = {
  ArrowLeft: '<',
  KeyA: '<',
  KeyD: '>',
  ArrowRight: '>',
  KeyJ: 'J',
  KeyK: 'K',
  KeyL: 'undo',
  Backspace: 'undo',
  Space: 'reset',
}
const info = '左右移一步，J / K 施展星术，L 撤回，空格重置'
const heading = ['初遇', '变奏', '终试']
const readable = (s: Sigil) => s.logic.rules.filter(c => !['J', 'K'].includes(c[0]))
const roleExplanation = (s: Sigil) => {
  const l = s.logic
  const v = l.rules.find(x => x[2] === 'repeat')
  if (v && l.delay === 1) return '台下菱形标出灯灵下一站。每回合结束，灯灵移到你本回合出发的位置。'
  if (v)
    return '台下菱形预告灯灵的下一站。前 ' + (l.delay - 1) + ' 步内若没有足够的历史，灯灵会回到初始位置。'
  if (l.rules.some(c => c[3] === 'mirror' || c[3] === 'opposite'))
    return '以 4 号台为中心，1 与 7、2 与 6、3 与 5 互为镜像。'
  if (l.goals.includes('harvest')) return '点亮星台才有光可收。收光后星台熄灭，资源会保留。'
  return '先规划两个动作的顺序。条件不符时按键仍会推进回合。'
}
function EmptyLab() {
  const { talk, fresh } = useWorkshop()
  return (
    <section className="iv-empty">
      <FlaskConical />
      <h2>让设计师发明一条规则</h2>
      <p>可以改变触发时机、作用对象、角色关系和过关条件。每套机制都要通过三段解法验证，才能进入主线。</p>
      {prompts.map(k => (
        <button key={k} onClick={() => talk(k)}>
          {k}
          <ArrowRight />
        </button>
      ))}
      <Btn kind="tint" onClick={() => fresh()} icon={<MessageCirclePlus />}>
        从新需求开始
      </Btn>
    </section>
  )
}

export function LabRoom() {
  const { p } = useWorkshop()
  if (p.d.voyage && !p.air && !p.lab) return <VoyageRoom />
  return p.air ? <AirRoomView lab={p.air} /> : <StarRoom />
}
function StarRoom() {
  const w = useWorkshop(),
    { p, go, pick, update, compare } = w
  const { toast } = useStudio()
  const [busy, run] = useState(false)
  const [why, fail] = useState('')
  const token = useRef<AbortController | null>(null)
  useEffect(() => () => token.current?.abort(), [])
  const lab = p.lab
  const list = lab?.options || (p.d.sigil ? [p.d.sigil] : [])
  const index = Math.max(0, Math.min(w.index, list.length - 1))
  const s = list[index]
  const descriptions = hints(list)
  const sibling = index ? 0 : 1
  const current = labIndex(p)
  const first = s && list.find((_, i) => i !== index)
  const previous = lab?.parent || first
  const active = !!s && !!p.d.sigil && signature(s) === signature(p.d.sigil)
  const lockKey =
    p.d.wind && p.locks.includes('wind')
      ? 'wind'
      : p.locks.includes('sigil')
        ? 'sigil'
        : p.d.wind
          ? 'wind'
          : 'sigil'
  const locked = p.locks.includes(lockKey)
  const propose = async (trait?: Trait) => {
    if (busy || p.job) return
    run(true)
    fail('')
    const cancel = (token.current = new AbortController())
    try {
      const note = trait ? '换目标。' + challenges[trait] : '换一批规则'
      const input = proposalInput(note, crypto.getRandomValues(new Uint32Array(1))[0], p, s)
      if (trait) input.aim = [trait]
      const lab = await generateLab(input, p, cancel.signal)
      if (cancel.signal.aborted) return
      if (
        update(x =>
          dialogue(
            writeEvent(installLab(x, lab), ['mix'], '重新发明玩法', intention(lab.intent)),
            note,
            labReport(lab),
            'lab',
          ),
        )
      ) {
        pick(0)
        remember(q => q.delete('idea'))
        toast('已保留主线，实验室换了一批玩法。')
      }
    } catch (e) {
      if (!cancel.signal.aborted) fail(message(e))
    } finally {
      if (!cancel.signal.aborted) run(false)
    }
  }
  return (
    <div className="iv-page iv-lab">
      <div className="iv-title">
        <div>
          <h1>玩法实验室</h1>
          <LabHistory busy={busy} />
          <LabSwitch />
        </div>
        <div className="iv-actions">
          <Btn
            icon={<RefreshCw className={busy ? 'spin' : ''} />}
            disabled={busy || !!p.job}
            onClick={() => propose()}
            title="按已有要求在本地继续搜索"
          >
            {busy ? '推演中' : s ? '换一批' : '自主发明'}
          </Btn>
          {list.length > 1 && (
            <Btn
              kind="tint"
              icon={<Columns2 />}
              onClick={() => compare({ a: 'sigil-' + index, b: 'sigil-' + sibling, frame: 17 })}
            >
              平行试玩
            </Btn>
          )}
        </div>
      </div>
      {why && (
        <div role="alert" className="iv-error">
          {why}
        </div>
      )}
      {!s ? (
        <EmptyLab />
      ) : (
        <>
          <div className="iv-choice" role="group" aria-label="原创规则提案">
            {list.map((item, i) => (
              <button
                key={i}
                aria-pressed={i === index}
                aria-label={'方案 ' + letter(i) + ' ' + item.name}
                onClick={() => {
                  pick(i)
                  fail('')
                }}
              >
                <b>{letter(i)}</b>
                <span>
                  <strong>{item.name}</strong>
                  <small title={descriptions[i]}>{descriptions[i]}</small>
                </span>
                {i === current && <em>主线</em>}
              </button>
            ))}
          </div>
          <InputContrast list={list} selected={index} />
          {current === -1 && (p.d.sigil || p.d.wind) && (
            <div className="iv-different">
              当前主线为「{p.d.wind?.name || p.d.sigil?.name}」，与本轮提案不同。
              <button className="iv-text" onClick={() => w.play({ d: p.d })}>
                试玩当前主线 <ArrowUpRight />
              </button>
            </div>
          )}
          <LabPlay
            explore={{ aim: lab?.aim, run: propose, busy }}
            key={signature(s)}
            s={s}
            alternative={previous}
            id={index}
            active={active}
            locked={locked}
          />
          <div className="iv-tools">
            {lab && (
              <span>
                本轮比较 {lab.stats.examined} 套规则　·　{lab.stats.admitted} 套通过验证　·　保留{' '}
                {list.length} 套
              </span>
            )}
            <button className="iv-text" disabled={!!p.job} onClick={() => update(x => block(x, lockKey))}>
              {locked ? <Lock /> : <Unlock />}
              {locked ? '解锁' : '锁定'}主线{lockKey === 'wind' ? '动作' : '星台'}
            </button>
            <button className="iv-text" onClick={() => go('canvas')}>
              返回画布 <ArrowUpRight />
            </button>
          </div>
          {lab && <ClauseBench key={signature(s) + lab.generation} s={s} lab={lab} index={index} />}
        </>
      )}
    </div>
  )
}
export function LabPlay({
  s,
  alternative,
  id,
  active,
  locked,
  explore,
}: {
  explore: Explorer
  s: Sigil
  alternative?: Sigil
  id: number
  active: boolean
  locked: boolean
}) {
  const { p, go, pausedUI, stage, play, talk } = useWorkshop()
  const { a, error } = useAtlas()
  const [b, set] = useState(() => startBoard(s, 0, ticks()))
  const [assist, report] = useState('')
  const [reel, demonstrate] = useState('')
  const [station, show] = useState<'rule' | 'proof' | 'aim'>(explore.draft?.tab || 'rule')
  const [cut, drop] = useState<number>()
  const [passed, award] = useState<number[]>([])
  const canvas = useRef<HTMLCanvasElement>(null)
  const l = s.logic,
    m = useMemo(() => investigate(s), [s])
  const design = withSigil(p.d, s)
  const r = arena(b),
    g = orbit(b)
  const frozen = b.won || exhausted(b)
  const passives = readable(s)
  const total = m.shortest[b.index]
  const next = (index: number, path = '') => {
    set(startBoard(s, index, ticks()))
    demonstrate(path)
    report('')
    drop(undefined)
  }
  const demo = (path = r.witness) => {
    if (reel) {
      demonstrate('')
      return
    }
    next(b.index, path)
  }
  const step = (key: Action | 'reset' | 'undo') => {
    demonstrate('')
    report('')
    drop(undefined)
    if (frozen && key !== 'undo' && key !== 'reset') return
    const nb = playStep(b, key, ticks())
    if (nb.blocked) report('已经在尽头了，换个方向试试。')
    else if (!['undo', 'reset'].includes(key) && packed(orbit(nb)) === packed(g))
      report('状态未变。确认星术的触发条件和目标位置。')
    set(nb)
    if (nb.won && !passed.includes(nb.index)) award(prev => [...prev, nb.index])
  }
  useEffect(() => {
    if (!reel || pausedUI || !a) return
    const timer = setTimeout(
      () => {
        if (b.won || b.path.length >= reel.length) {
          demonstrate('')
          return
        }
        const nb = playStep(b, reel[b.path.length] as Action, ticks())
        set(nb)
        if (nb.won || nb.path.length >= reel.length) {
          demonstrate('')
          report('已演示完整按键。重置后试试你自己的路径。')
        }
      },
      b.path ? 580 : 310,
    )
    return () => clearTimeout(timer)
  }, [b, reel, pausedUI, a])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        pausedUI ||
        e.isComposing ||
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target as HTMLElement)?.closest('textarea,input,select,[contenteditable],[role="dialog"]')
      )
        return
      if (!inputs[e.code] || (e.code === 'Space' && (e.target as Element)?.closest('button'))) return
      e.preventDefault()
      if (!e.repeat) step(inputs[e.code])
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  useEffect(() => {
    const c = canvas.current?.getContext('2d')
    if (!c || !a) return
    const quiet = matchMedia('(prefers-reduced-motion:reduce)').matches
    let frame = 0,
      last = 0
    const render = (now: number) => {
      if (!last || now - last > 31) {
        drawBoard(c, b, a, p.d.hero, now * 0.06, { quiet, lab: true })
        last = now
      }
      if (!quiet && !pausedUI) frame = requestAnimationFrame(render)
    }
    render(performance.now())
    return () => cancelAnimationFrame(frame)
  }, [a, b, p.d.hero, pausedUI])
  const tip = exhausted(b) ? '步数用完，撤回或重置本关。' : assist || (b.won ? '星台已点亮！' : '')
  const rulesChanged = alternative ? distance(l, alternative.logic) : 0
  const cutCount = cut === undefined ? 0 : m.ablated[cut]
  const one = () => (!frozen && !reel ? report(nextStep(b)) : undefined)
  const other = alternative && signature(alternative) !== signature(s)
  const preview = (key: Action) => {
    const result = transition(compile(l), r, g, key)
    if (result === g) return '已经到边界'
    return '行动后你在 ' + (result.x + 1) + '，灯灵在 ' + (result.y + 1)
  }
  return (
    <>
      <div className="iv-lab-body">
        <div className="iv-stage">
          <div className="iv-scenes" role="group" aria-label="选择星台">
            {s.rooms.map((x, j) => (
              <button key={j} aria-pressed={b.index === j} onClick={() => next(j)}>
                {passed.includes(j) ? <Check /> : '0' + (j + 1)}　{heading[j]}
                <small>{x.limit} 步</small>
              </button>
            ))}
          </div>
          <div className="iv-playfield">
            <canvas
              width="1280"
              height="720"
              tabIndex={0}
              ref={canvas}
              data-actions={b.path}
              data-solved={b.won}
              data-level={b.index + 1}
              aria-label={s.name + ' ' + goalText(l, r) + '。' + info + '。' + outcome(b)}
            />
            {!a && <b>{error ? '美术载入失败，请刷新。' : '正在加载云海…'}</b>}
            <div className="iv-caption">
              <div>
                <strong>{goalText(l, r)}</strong>
                <span aria-live="polite">{outcome(b)}</span>
              </div>
              {b.won ? (
                <button
                  onClick={() =>
                    b.index < 2
                      ? next(b.index + 1)
                      : explore.draft
                        ? explore.draft.submit()
                        : play({ d: design })
                  }
                >
                  {b.index < 2 ? '下一关' : explore.draft?.label || '试玩主线'}
                  <ArrowRight />
                </button>
              ) : (
                <button onClick={one} disabled={frozen || !!reel}>
                  <Lightbulb />
                  提示
                </button>
              )}
            </div>
          </div>
          <div className="iv-keys" aria-label="星台操作">
            {(['<', '>', 'J', 'K'] as const).map(k => {
              const move = k === '<' || k === '>',
                word = k === '<' ? '左移' : k === '>' ? '右移' : actionText(l, k)
              return (
                <button
                  disabled={frozen}
                  key={k}
                  aria-label={symbols[k] + ' ' + word}
                  className={move ? 'is-arrow' : 'is-power'}
                  title={word + ' · ' + preview(k)}
                  onClick={() => step(k)}
                >
                  <kbd>{k === '<' ? <ArrowLeft /> : k === '>' ? <ArrowRight /> : k}</kbd>
                  {!move && <span>{word}</span>}
                </button>
              )
            })}
          </div>
          <div className="iv-history">
            <div aria-live="polite" aria-label="已走路径">
              {b.path ? shown(b.path) : '方向键移动　J / K 施术'}
            </div>
            <button onClick={() => step('undo')} disabled={!b.path}>
              <Undo2 />
              撤回
            </button>
            <button onClick={() => step('reset')}>
              <RotateCcw />
              重置
            </button>
            <button onClick={() => demo()}>
              {reel ? <Pause /> : <Play />}
              {reel ? '暂停' : '演示'}
            </button>
          </div>
          {tip && (
            <p className="iv-hint" role="status">
              {tip}
            </p>
          )}
        </div>
        <div className="iv-spec">
          <div className="iv-tabs">
            <button onClick={() => show('rule')} aria-pressed={station === 'rule'}>
              玩法规则
            </button>
            <button onClick={() => show('aim')} aria-pressed={station === 'aim'}>
              体验目标
            </button>
            <button onClick={() => show('proof')} aria-pressed={station === 'proof'}>
              验证记录
            </button>
          </div>
          {station === 'aim' ? (
            <AimPanel current={s} explore={explore} />
          ) : station === 'rule' ? (
            <>
              <AimHint aim={explore.aim} open={() => show('aim')} />
              <div className="iv-list">
                {l.rules.map((rule, i) => (
                  <div key={i}>
                    <small>{whenWords[rule[0]]}</small>
                    <b>{effectText(rule, l.delay)}</b>
                  </div>
                ))}
              </div>
              <p>
                {passives.length || l.goals.includes('harvest') || l.rules.some(c => c[3] === 'mirror')
                  ? roleExplanation(s)
                  : '每次移动或施术计一步。条件未满足时，回合也会推进。'}
              </p>
              <p className="iv-guide">
                {l.goals.includes('glow') || l.goals.includes('exact') ? '金环是目标，亮灯会显示对勾。' : ''}
                规则按上方顺序执行。
              </p>
              <button
                className="iv-text"
                onClick={() =>
                  explore.draft ? explore.draft.write() : talk('在方案 ' + letter(id) + ' 上，')
                }
              >
                {explore.draft ? '继续描述想法' : '让制作人修改'} <ArrowUpRight />
              </button>
            </>
          ) : (
            <>
              <div className="iv-testnumbers">
                <span>
                  最短解 <strong>{total || '？'} 步</strong>
                </span>
                <span>
                  三段解法 <strong>{m.replayable ? '全部复现' : '未通过'}</strong>
                </span>
                <span>
                  重复单键 <strong>均未通关</strong>
                </span>
                {other && (
                  <span>
                    与{p.lab?.parent ? '上轮' : '对照'}状态不同 <strong>{rulesChanged}%</strong>
                  </span>
                )}
              </div>
              <b>移除一条规则会怎样？</b>
              <div className="iv-cuts">
                {l.rules.map((r, i) => (
                  <button
                    key={i}
                    aria-label={'移除第 ' + (i + 1) + ' 条进行复放'}
                    title={describe(l)[i]}
                    aria-pressed={cut === i}
                    onClick={() => drop(i)}
                  >
                    {whenWords[r[0]]}
                  </button>
                ))}
              </div>
              <p aria-live="polite">
                {cut === undefined
                  ? '选择一条，查看原有三段解法中哪些会失效。'
                  : '移除「' +
                    effectText(l.rules[cut], l.delay) +
                    '」后，' +
                    cutCount +
                    ' / 3 条原解失效。仍可能有其他解法。'}
              </p>
              {cut !== undefined && (
                <p>
                  {s.rooms
                    .map((x, i) => heading[i] + (solves(l, x, x.witness, cut) ? ' ✓' : ' ×'))
                    .join('　')}
                </p>
              )}
            </>
          )}
          <div className="iv-ctas">
            {explore.draft ? (
              <Btn
                kind="primary"
                icon={<ArrowRight />}
                disabled={explore.busy}
                onClick={explore.draft.submit}
              >
                {explore.draft.label}
              </Btn>
            ) : active ? (
              <Btn icon={<Gamepad2 />} kind="primary" onClick={() => play({ d: design })}>
                试玩主线
              </Btn>
            ) : (
              <Btn kind="primary" disabled={!!p.job || locked} onClick={() => stage(design)} icon={<Check />}>
                {locked ? '主线已锁定' : '接入主线'}
              </Btn>
            )}
            {!active && !explore.draft && (
              <Btn onClick={() => play({ d: design })} title="先试一遍完整冒险" icon={<Gamepad2 />}>
                试玩
              </Btn>
            )}
            {!active && !explore.draft && complete(p) && !p.job && !pending(p) && !locked && (
              <button className="iv-text iv-wide" onClick={() => stage(design, true)}>
                先交给 RSI 复验 <ArrowRight />
              </button>
            )}
          </div>
        </div>
      </div>
      {!explore.draft && (
        <ProofPanel
          key={b.index}
          index={b.index}
          s={s}
          playPath={path => next(b.index, path)}
          go={() => go('fun')}
        />
      )}
    </>
  )
}
function ProofPanel({
  s,
  index,
  playPath,
  go,
}: {
  s: Sigil
  index: number
  playPath: (keys: string) => void
  go: () => void
}) {
  const m = investigate(s)
  const fork = m.forks.find(f => f.room === index && f.prefix.length > 0)!
  const audit = stress(s.logic, true)
  return (
    <div className="iv-audit">
      <div>
        <span>
          <FlaskConical />
          设计师实验
        </span>
        <button className="iv-text" onClick={go}>
          <HeartPulse />
          玩家更喜欢哪版？
          <ArrowRight />
        </button>
      </div>
      <details>
        <summary>
          同一步，换个动作会怎样？
          <ChevronDown />
        </summary>
        <p>
          在「{shown(fork.prefix)}」后分别尝试下一个动作，计算最终过关要多走几步。点一条可行路径看完整演示。
        </p>
        <div className="iv-paths">
          {fork.options.map(x => (
            <button disabled={!x.route} key={x.key} onClick={() => playPath(x.route)}>
              <b>{symbols[x.key]}</b>
              <span>
                {x.route
                  ? x.extra === 0
                    ? '同样快'
                    : '多走 ' + x.extra + ' 步'
                  : x.extra === -2
                    ? '搜索达上限'
                    : '余步无解'}
              </span>
              {x.route && <FastForward />}
            </button>
          ))}
        </div>
      </details>
      <details>
        <summary>
          它能适应新布局吗？
          <ChevronDown />
        </summary>
        <p>
          独立抽取 {audit.total} 个未用于生成的初始布局，限 11 步。找到解 {audit.solvable} 个，其中{' '}
          {audit.low} 个过短或单键可解。另有 {audit.limited}{' '}
          个搜到计算上限。这里没有用新布局替换已交付的三关。
        </p>
        <p>
          固定 3 个场景，每个场景输入 6 组按键，逐步对比角色、灯光与库存的 108
          个状态。状态相同的规则不会重复入选。
        </p>
      </details>
    </div>
  )
}
