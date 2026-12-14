import { useState, useRef, useEffect, useMemo } from 'react'
import { DesignerPlay } from './DesignerPlay.tsx'
import { Library } from './Library.tsx'
import { Sparkles, BookOpen, Compass, RotateCw, Check, Play, StopCircle, ChevronRight } from 'lucide-react'
import { goals } from '../core/evaluate.ts'
import {
  directory,
  lenses,
  prompts,
  localPitches,
  measurePitches,
  journey,
  type Lens,
  type Pitch,
} from '../core/designer.ts'
import { questionFor } from '../core/choice.ts'
import { defaultGoal, refName } from '../core/project.ts'
import { proposal } from '../core/producer.ts'
import { diff, key, verifyChange } from '../core/spec.ts'
import { useStudio } from '../studio.tsx'
import { Badge, Btn, message } from './ui.tsx'
export type Selection = { pitch: Pitch; reason: string }
const axis = ['风险与收益', '时机与连招', '投入与回报', '难度与空间']
const units = { space: '断口宽度', jump: '跨越距离', grow: '每日市价', rally: '弯道强度' }
export function Pitches({
  apply,
  selection,
  details,
}: {
  apply: (choice: Selection) => void
  selection?: Selection
  details: (tab: string) => void
}) {
  const ui = useStudio(),
    { p, s, v, draft, settings, busy } = ui,
    k = s.kind
  const [lens, pick] = useState<Lens>('策略取舍'),
    [text, enter] = useState(''),
    [round, iterate] = useState(0)
  const [pitches, show] = useState<Pitch[]>([]),
    [note, say] = useState(''),
    [working, work] = useState(false)
  const [target, setTarget] = useState(0)
  const [browse, openLibrary] = useState(false),
    [names, keep] = useState<string[]>([])
  const options = useMemo(() => directory(s), [s])
  const goal = p.priority || defaultGoal[k],
    remote = settings.model === 'astra'
  const raw = draft || s
  const samples =
    s.mission === 'flight'
      ? [
          '低补给航道直飞，高补给时偏航',
          '每次穿环刷新推进冷却',
          '后半程连续穿环获得护盾',
          '第 2 区补氧 9 秒，右侧补给',
        ]
      : s.mission === 'escape'
        ? [
            '直冲安全门还是绕行争取时间',
            '每次避开震荡波时刷新推进冷却',
            '把连续无损的奖励留到后半程',
            '第 2 区断口 3.8 米，补氧 9 秒',
          ]
        : prompts[k]
  const values = useMemo(() => journey(raw), [raw])
  const at = Math.min(target, values.length - 1)
  const mounted = useRef(true)
  const canReplace = !draft || (!!selection && key(selection.pitch.spec) === key(draft))
  useEffect(
    () => () => {
      mounted.current = false
    },
    [],
  )
  const request = text.trim() || lens
  const locked = p.locks.join()
  useEffect(() => {
    show([])
    say('')
  }, [locked])
  function choose(pitch: Pitch) {
    try {
      verifyChange(s, pitch.spec, p.locks)
      apply({ pitch, reason: pitch.from === '玩法组合' ? '组合玩法 · ' + pitch.title : request })
    } catch (e) {
      say(message(e))
    }
  }
  async function generate() {
    if (working || busy || !canReplace) return
    ui.runner.current?.pause()
    work(true)
    say('')
    const task = {
      ...proposal(text.trim(), k, s, p.locks, undefined, p.lab[v.id]),
      intent: p.intent + ' 优先验证「' + goals[goal] + '」。',
      audience: p.audience,
      brief: p.brief,
    }
    try {
      let list: Pitch[] = []
      if (remote) {
        const result = await ui.design({
          ...task,
          prompt: (
            '设计方向为' +
            lens +
            '。' +
            (text.trim() || '给出一个能改变玩家决策的具体新玩法。') +
            (round ? '从不同角度再设计，避免重复 ' + pitches.map(x => x.title).join('、') : '')
          ).slice(0, 1400),
        })
        if (!mounted.current) return
        say(result.reply)
        if (result.idea) list = [{ ...result.idea, from: 'Astra' }]
      } else {
        await new Promise<void>(r => requestAnimationFrame(() => r()))
        if (!mounted.current) return
        const result = localPitches(task, lens, round)
        list = result.pitches
        say(result.note)
      }
      const measured = measurePitches(s, list, goal)
      if (!mounted.current) return
      show(measured)
      iterate(round + 1)
      if (measured.length) choose(measured[0])
    } catch (error) {
      say(error instanceof Error && error.name === 'AbortError' ? '已取消提案。' : message(error))
    } finally {
      if (mounted.current) work(false)
    }
  }
  return (
    <div className="pitch-pane">
      <section className="design-section first">
        <h3>
          玩法提案 <Badge>{remote ? 'Astra 6.3' : '本地推演'}</Badge>
          <div style={{ flex: 1 }} />
          <button
            className="text-action accent pattern-index"
            disabled={!canReplace || working || !!busy}
            aria-label="玩法库"
            onClick={() => {
              ui.runner.current?.pause()
              openLibrary(true)
            }}
          >
            <BookOpen />
            玩法库 · {options.length}
          </button>
        </h3>
        {browse && (
          <Library
            close={() => openLibrary(false)}
            names={names}
            keep={keep}
            preview={pitch => {
              openLibrary(false)
              show([pitch])
              say('')
              iterate(0)
              choose(pitch)
              requestAnimationFrame(() =>
                document.querySelector('.pitch-option')?.scrollIntoView({ block: 'nearest' }),
              )
            }}
          />
        )}
        <p className="help pitch-brief">{p.intent}</p>
        <div className="lens-choices">
          {lenses.map((label, i) => (
            <button
              type="button"
              key={label}
              aria-pressed={lens === label}
              disabled={working}
              onClick={() => {
                pick(label)
                iterate(0)
                show([])
                say('')
                if (samples.includes(text)) enter('')
              }}
            >
              <b>{label}</b>
              <small>{axis[i]}</small>
            </button>
          ))}
        </div>
        <div className="pitch-entry">
          <textarea
            aria-label="设计要求"
            rows={2}
            maxLength={1200}
            placeholder={samples[lenses.indexOf(lens)]}
            value={text}
            disabled={working}
            onChange={e => {
              enter(e.target.value)
              iterate(0)
              show([])
              say('')
            }}
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                generate()
              }
            }}
          />
          <button
            className="text-action accent"
            disabled={working}
            onClick={() => {
              enter(samples[lenses.indexOf(lens)])
              iterate(0)
              show([])
              say('')
            }}
          >
            用这个例子
          </button>
        </div>
        <div className="pitch-actions">
          <span>
            {refName(v)} · {goals[goal]}
          </span>
          {busy && remote ? (
            <Btn kind="tint" icon={<StopCircle />} onClick={ui.cancel}>
              取消生成
            </Btn>
          ) : (
            <Btn
              kind="primary"
              disabled={!canReplace}
              loading={working}
              icon={round ? <RotateCw /> : <Sparkles />}
              onClick={generate}
            >
              {working ? '正在试跑' : round ? '再提一组' : remote ? '生成提案' : '推演玩法'}
            </Btn>
          )}
        </div>
        {!canReplace && <p className="help">请先保存或放弃正在编辑的改动，再生成独立提案。</p>}
        {note && (
          <p className="help" role="status">
            {note}
          </p>
        )}
        {pitches.length > 0 && (
          <div className="pitch-options">
            <div className="pitch-head">
              <b>可试玩方案</b>
              <small>相同 6 张地图 · 每版 18 局</small>
            </div>
            {pitches.map(x => {
              const current = !!draft && key(draft) === key(x.spec),
                d = x.lab!
              return (
                <button
                  key={key(x.spec)}
                  aria-pressed={current}
                  className="pitch-option"
                  disabled={!canReplace || working}
                  onClick={() => choose(x)}
                >
                  <span className="pitch-title">
                    <b>{x.title}</b>
                    <small>
                      {current ? (
                        <>
                          <Check />
                          预览中
                        </>
                      ) : (
                        <>
                          <Play />
                          试玩
                        </>
                      )}
                    </small>
                  </span>
                  <span>{x.note}</span>
                  <span className="pitch-result">
                    达成 {d.won}/{d.total} · 平均失误 {d.errors.toFixed(1)} 次
                  </span>
                  {current && (
                    <>
                      <span className="pitch-take">
                        {d.valid
                          ? questionFor(x.spec).a +
                            '占优 ' +
                            d.first +
                            ' 次，' +
                            questionFor(x.spec).b +
                            '占优 ' +
                            d.second +
                            ' 次。'
                          : '当前决策点没有有效对照。'}
                        {!d.exit ? ' 三种脚本在当前地图均未达成。' : ''}
                      </span>
                      <span className="pitch-test">
                        <b>验证</b>　{x.hypothesis}
                      </span>
                      <span className="pitch-test">
                        <b>代价</b>　{x.risk}
                      </span>
                      <span className="pitch-take">
                        {x.from} · {diff(s, x.spec).join('，')}
                      </span>
                      {x.unmet.length > 0 && <span className="pitch-take">{x.unmet.join('。')}</span>}
                    </>
                  )}
                </button>
              )
            })}
            <p className="help">结果来自脚本试玩。玩家是否更愿意重玩，留给真人盲测验证。</p>
          </div>
        )}
      </section>
      <DesignerPlay key={key(raw)} spec={raw} />
      <section className="design-section">
        <h3>
          关卡节奏 <Badge>{raw.mission === 'flight' ? '航道收束' : units[k]}</Badge>
        </h3>
        <div className="journey" aria-label="查看关卡数据">
          {values.map((x, i) => (
            <button
              aria-label={x.label + ' ' + x.detail}
              key={i}
              onClick={() => setTarget(i)}
              aria-pressed={i === at}
              title={x.detail}
              style={{ height: Math.max(10, x.intensity * 0.7) + 'px' }}
            />
          ))}
        </div>
        <div className="pitch-head">
          <span>
            {values[at].label} · {values[at].detail}
          </span>
          <button className="text-action" onClick={() => details('数值与地图')}>
            调整地图 <ChevronRight size={14} />
          </button>
        </div>
      </section>
      <section className="design-section">
        <h3>
          自由组合 <Compass size={16} />
        </h3>
        <p className="help">
          在「玩法」中组合已有机制，在「联动」中为事件加入条件与结果。新类型或全新动作仍需扩展游戏引擎。
        </p>
        <div className="pitch-actions">
          <Btn onClick={() => details('玩法')}>选择机制</Btn>
          <Btn kind="tint" onClick={() => details('联动')}>
            编排联动
          </Btn>
        </div>
      </section>
    </div>
  )
}
