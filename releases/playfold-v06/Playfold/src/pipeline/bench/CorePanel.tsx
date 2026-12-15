import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Download,
  GitFork,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react'
import { fingerprint, type Design } from '../../tide/design.ts'
import { Film } from '../../tide/Film.tsx'
import { useWorkshop } from '../context.tsx'
import { edition } from '../production.ts'
import { download } from '../../delivery.ts'
import { mechanisms, checks, caseNames, type Receipt } from './mechanisms.ts'
import { toggleGrace } from './choice.ts'
import { experiment, type Experiment } from './reels.ts'
import { ReviewPanel } from './ReviewPanel.tsx'
import sample from './pair.json' with { type: 'json' }
import comparison from './comparison.json' with { type: 'json' }
import selection from './selection.json' with { type: 'json' }
import './core.css'

export const sections = { proof: '取舍验证', review: '人工评审', study: '新旧对照' }
export type CoreView = keyof typeof sections
export type ViewCore = (tab: CoreView) => void

export function CoreLink({ d, open, disabled }: { d: Design; open: ViewCore; disabled?: boolean }) {
  const m = useMemo(() => mechanisms(d), [d])
  const first = m.findings.find(x => !x.proven)
  const text = first
    ? '待验证 · ' + checks[first.id][0]
    : m.proven.includes('X01')
      ? '延迟操作，护幕能否开门？'
      : d.wind
        ? '少一次发力，能穿环吗？'
        : d.sigil
          ? '拿掉一个按键，解法还成立吗？'
          : m.proven.length + ' 项有操作证据'
  return (
    <button className="gqc-entry" disabled={disabled} onClick={() => open('proof')}>
      <GitFork />
      <b>取舍验证</b>
      <span>{text}</span>
      <ChevronRight />
    </button>
  )
}

export function RoundChoices({ receipt: r }: { receipt: Receipt }) {
  const total = r.hold.from.filter(k => r.sample.from.includes(k)).length
  return (
    <details className="gqc-disclosure">
      <summary>
        <span>取舍复验</span>
        <b>
          {r.lost.length
            ? '需复核 ' + caseNames(r.lost)
            : r.unconfirmed.length
              ? '新增未复现'
              : r.gained.length
                ? '新增 ' + caseNames(r.gained)
                : r.hold.to
                  ? '保留 ' + total + ' 项'
                  : '基准 ' + total + ' 项'}
        </b>
        <ChevronDown />
      </summary>
      {[r.sample, r.hold].map((x, i) => (
        <div key={i}>
          <strong>
            {i ? '复验' : '初筛'} · 场景 {x.seed}
          </strong>
          <p>原版　{caseNames(x.from) || '暂无配对证据'}</p>
          {x.to && <p>候选　{caseNames(x.to) || '暂无配对证据'}</p>}
        </div>
      ))}
    </details>
  )
}

function Replay({ test }: { test: Experiment }) {
  const len = test.shots[0].reel.trace.length
  const [t, seek] = useState(len)
  const [running, run] = useState(false)
  const pos = useRef(len)
  useEffect(() => {
    if (!running) return
    let req = 0,
      last = performance.now()
    const frame = (now: number) => {
      pos.current = Math.min(len, pos.current + Math.min(Math.max(0, now - last), 100) * 0.06)
      last = now
      seek(Math.floor(pos.current))
      if (pos.current < len) req = requestAnimationFrame(frame)
      else run(false)
    }
    req = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(req)
  }, [running, len])
  return (
    <div className="gqc-player">
      <div className="gqc-shots">
        {test.shots.map(s => (
          <div key={s.name}>
            <div className="gqc-frame">
              <Film
                label={s.name + '同帧回放'}
                reel={s.reel}
                width={640}
                frame={t}
                options={{ hud: false }}
              />
            </div>
            <div>
              <b>{s.name}</b>
              <span data-good={s.passed}>{s.caption}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="gqc-scrub">
        <button
          type="button"
          aria-label={running ? '暂停回放' : t >= len ? '从头回放' : '继续回放'}
          onClick={() => {
            if (!running && pos.current >= len) {
              pos.current = 0
              seek(0)
            }
            run(v => !v)
          }}
        >
          {running ? <Pause /> : t >= len ? <RotateCcw /> : <Play />}
          <span>{running ? '暂停' : '回放'}</span>
        </button>
        <input
          aria-label="对照进度"
          type="range"
          min="0"
          max={len}
          value={t}
          onChange={e => {
            run(false)
            pos.current = e.target.valueAsNumber
            seek(pos.current)
          }}
        />
        <small>
          {(t / 60).toFixed(1)} / {(len / 60).toFixed(1)} 秒
        </small>
      </div>
    </div>
  )
}

function Proof({ d, open }: { d: Design; open: ViewCore }) {
  const [wait, pick] = useState(1)
  const [alter, change] = useState(false)
  const x = useMemo(() => experiment(d, wait, alter), [d, wait, alter])
  const detail = useMemo(() => mechanisms(alter ? toggleGrace(d) : d), [d, alter])
  return (
    <>
      {x && (
        <div className="gqc-demo">
          <h3>{x.title}</h3>
          {x.waits && (
            <div className="gqc-params">
              <div className="gqc-segment" role="group" aria-label="第一枚印记后停手时长">
                {x.waits.map((t, i) => (
                  <button key={t} aria-pressed={wait === i} onClick={() => pick(i)}>
                    {t ? '停 ' + t + ' 秒' : '不停手'}
                  </button>
                ))}
              </div>
              <button
                className="gqc-switch"
                role="switch"
                aria-checked={alter}
                onClick={() => change(!alter)}
              >
                <i />
                {d.voyage?.grace ? '移除续时' : '加入续时'}
              </button>
            </div>
          )}
          <Replay key={wait + '-' + alter} test={x} />
          <div className="gqc-text" role="status">
            <b>{alter ? '临时对照' : '当前版本'}</b>
            {x.result}
          </div>
          <p>
            {x.note}
            {x.waits ? ' 临时对照不改项目。' : ''}
          </p>
        </div>
      )}
      <details className="gqc-disclosure" open={!x}>
        <summary>
          <span>{alter ? '对照机制' : '本版机制'}</span>
          <b>
            {detail.proven.length} / {detail.findings.length} 项已复现
          </b>
          <ChevronDown />
        </summary>
        {detail.findings.map(f => (
          <div key={f.id}>
            <strong>{checks[f.id][0]}</strong>
            <span data-good={f.proven}>{f.proven ? '已复现' : '待验证'}</span>
            <p>{f.detail}</p>
          </div>
        ))}
        <p>场景 {detail.seed}，配对操作只验证规则后果。玩法是否吸引玩家，需要独立试玩。</p>
      </details>
      <div className="gqc-bottom">
        <button className="gq-link" onClick={() => open('study')}>
          查看 30 个项目对照 <ArrowRight />
        </button>
        <button className="gq-link" onClick={() => open('review')}>
          人工评审 <ArrowRight />
        </button>
      </div>
    </>
  )
}
const groups = { fresh: '新项目', development: '已见项目', all: '全部' }
function Study({ close }: { close: () => void }) {
  const w = useWorkshop()
  const paired =
    w.p.contrasts?.some(d => fingerprint(d) === sample.left) &&
    w.p.versions.some(v => fingerprint(v.d) === sample.right)
  const [key, pick] = useState<keyof typeof groups>('fresh')
  const [fixed, setFixed] = useState(false)
  const batch = comparison[key],
    single = selection[key]
  const a = fixed ? single.previous : batch.before,
    b = fixed ? single.current : batch.after
  type Row = [string, number, number, string?, boolean?]
  const additional: Row[] = fixed
    ? [
        ['每模拟分钟受击', a.perMinute, b.perMinute, '', true],
        ['再战通关', a.returned, b.returned],
      ]
    : [
        [
          '一致回放 / ' + batch.before.replayTotal + ' 局',
          batch.before.deterministic,
          batch.after.deterministic,
        ],
        ['可复做项目', batch.before.repeatable, batch.after.repeatable],
      ]
  const rows: Row[] = [
    ['通关 / ' + a.played + ' 局', a.clears, b.clears],
    ['可通关章节路径', a.paths, b.paths],
    ['成功打法组合', a.distinct, b.distinct],
    ['总受击次数', a.damage, b.damage, '', true],
    ['预警轮廓达标率', a.calibration, b.calibration, '%'],
    ...additional,
  ]
  return (
    <div className="gqc-study">
      <div className="gqc-method">
        <h3>{fixed ? '同一批候选，选版会变吗？' : '最终游戏有哪些变化？'}</h3>
        <button type="button" onClick={() => setFixed(x => !x)}>
          {fixed ? '对比最终游戏' : '只换评测规则'}
          <ArrowRight />
        </button>
      </div>
      <p>
        {fixed
          ? '固定每轮起点、目标和候选顺序。两套规则分别选版，再用独立场景对比。'
          : '同一批创意、初始设计和操作策略，各优化 4 轮。新版也改了原型和候选生成。'}
      </p>
      <div className="gqc-segment" role="group" aria-label="选择对照组">
        {(Object.keys(groups) as (keyof typeof groups)[]).map(k => (
          <button key={k} aria-pressed={k === key} onClick={() => pick(k)}>
            {groups[k]} {comparison[k].projects}
          </button>
        ))}
      </div>
      <table aria-label="同组项目配对测试">
        <thead>
          <tr>
            <th>脚本实测</th>
            <th>{fixed ? '原规则' : '7.3'}</th>
            <th>{fixed ? '新规则' : '7.4'}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, left, right, unit = '', fewer]) => (
            <tr key={label}>
              <th>{label}</th>
              <td>
                {left}
                {unit}
              </td>
              <td data-good={left === right ? undefined : fewer ? left > right : right > left}>
                {right}
                {unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="gqc-text" role="status">
        {fixed && !single.different ? (
          <>
            <b>{single.rounds} 轮选版完全一致</b>
            只换评测规则，这组没有观察到提升。可以回到最终游戏，查看原型和候选一起变化的结果。
          </>
        ) : fixed ? (
          <>
            <b>
              {single.rounds} 轮中有 {single.different} 轮选版不同
            </b>
            涉及 {single.projectsChanged} 个项目。
            {!single.moreDecisions && !single.fewerDecisions
              ? '两组已验证的取舍相同。'
              : single.moreDecisions + ' 轮增加取舍，' + single.fewerDecisions + ' 轮丢失取舍。'}
          </>
        ) : (
          <>
            <b>{batch.projectsGainedChoices} 个项目新增有效取舍</b>
            {batch.projectsLostChoices} 个丢失。{batch.distinct.less} 个项目的成功打法组合减少，
            {batch.calibration.less} 个预警读数下降。
          </>
        )}
      </div>
      <p>
        {key === 'fresh'
          ? '策略确定后才评估这组创意。'
          : key === 'all'
            ? '含 18 个用于调试的已见项目。'
            : '这些项目用于调试，结果只作诊断。'}
        {fixed
          ? '每轮 6 个场景 × 7 种策略，含保留原版的轮次。沿用新版历史，按轮求和。同一项目的多轮相关。'
          : '每项目 6 个场景 × 7 种策略，路径和打法按项目求和。受击减少也可能意味着挑战降低。'}
        预警为校准镜头，未采集真人评价。
      </p>
      <div className="gqc-bottom">
        <button
          className="gq-link"
          onClick={() =>
            download(
              fixed ? 'Playfold-7.4-同候选复评.json' : 'Playfold-7.4-新旧对照.json',
              new Blob([JSON.stringify(fixed ? selection : comparison, null, 2)], {
                type: 'application/json',
              }),
            )
          }
        >
          <Download />
          导出三组摘要
        </button>
        {paired && (
          <button
            className="gq-link"
            onClick={() => {
              close()
              w.chooseTest(sample)
            }}
          >
            双版盲测 · 星海来信
            <ArrowRight />
          </button>
        )}
      </div>
    </div>
  )
}

export function CorePanel({
  initial,
  back,
  prototype,
  close,
}: {
  initial: CoreView
  back: () => void
  close: () => void
  prototype: boolean
}) {
  const { p, d } = useWorkshop()
  const [tab, change] = useState(initial)
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
  }, [])
  return (
    <section className="gqc" aria-label="核心评测">
      <div className="gqc-head">
        <button ref={ref} onClick={back} title="返回 Bench 概览" aria-label="返回评测概览">
          <ArrowLeft />
        </button>
        <div role="group" aria-label="核心评测视图">
          {(Object.keys(sections) as CoreView[]).map(k => (
            <button key={k} aria-pressed={tab === k} onClick={() => change(k)}>
              {sections[k]}
            </button>
          ))}
        </div>
      </div>
      {tab === 'proof' && <Proof d={prototype ? d : p.d} open={change} />}
      <div hidden={tab !== 'review'}>
        <ReviewPanel key={edition(p) || p.id} prototype={prototype} />
      </div>
      {tab === 'study' && <Study close={close} />}
    </section>
  )
}
