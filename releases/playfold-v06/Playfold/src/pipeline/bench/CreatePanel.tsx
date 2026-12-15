import { useMemo, useRef, useState, useEffect } from 'react'
import {
  ArrowRight,
  ArrowLeft,
  Check,
  ChevronDown,
  Download,
  Gamepad2,
  GitBranch,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Undo2,
} from 'lucide-react'
import { Film, useTransport } from '../../tide/Film.tsx'
import { bow, helmKey, sail, payout, fee, seaStatus, type Helms, weaveHint } from '../../tide/voyage.ts'
import { weaveName, weaveText, clauseName, shiftText, tides, triggers } from '../../tide/weave.ts'
import { fingerprint, type Design } from '../../tide/design.ts'
import type { Start } from '../../tide/Player.tsx'
import { ver } from '../../canvas/flow.ts'
import { download } from '../../delivery.ts'
import { useWorkshop } from '../context.tsx'
import { decide, type Line } from '../line.ts'
import type { Round } from '../evolve.ts'
import { judge, pairReviews, blindReading } from '../enjoy.ts'
import { createIssue, createMechanic } from './actions.ts'
import { rewardNames, switchTest } from './choice.ts'
import { Consequence } from './Consequence.tsx'
import { feedbackGoal, pressureText } from './pressure.ts'
import { goalText, trapShare } from './invention.ts'
import { helmTake, helmEntry, helmTrace, type Scenario, type Discovery } from './inventionProof.ts'
import type { Counts } from './agency.ts'
import './create.css'

type Creation = Round & { discovery: Discovery }
type Props = { play: (s: Start) => void; close: () => void; refine: () => void }
const letter = (i: number) => 'ABC'[i - 1]
const chance = (n: number) => (n / 100).toFixed(2) + '%'
const castTitle = (d: Design) => (d.voyage?.weave ? weaveName(d.voyage.weave) : '基础操作')
const holding = (r: Round) => r.accepted === undefined && (r.gate === 'ready' || r.gate === 'human')
const label = (r: Round, i = r.best) =>
  !i
    ? '保留原版'
    : i !== r.best
      ? r.candidates[i].blocked.length
        ? '未通过初筛'
        : '仅初筛'
      : holding(r)
        ? '待选版'
        : r.accepted && r.accepted !== r.from
          ? '已合入 ' + ver(r.accepted)
          : r.gate === 'blocked'
            ? '复验未通过'
            : '保留原版'
function hands(d: Design, s: Scenario, play: Props['play']) {
  play({
    title: castTitle(d),
    seed: 17,
    d,
    entry: helmEntry(s),
    prefix: helmTrace(s.prefix, 26, 21),
    rehearsal: true,
    hands: true,
  })
}
const words: Record<Helms, string> = { '<': '向左', '>': '向右', J: '直行', K: '变轨', F: '联动' }
function TakeOver({
  d,
  test,
  back,
  play,
}: {
  d: Design
  test: Scenario
  back: () => void
  play: Props['play']
}) {
  const [keys, set] = useState(test.prefix)
  const [note, warn] = useState('')
  const container = useRef<HTMLDivElement>(null)
  const reel = useMemo(() => helmTake(d, test, keys, 24, 20), [d, test, keys])
  const board = reel.game.voyage!
  const state = bow(board)
  const move = (k: Helms) => {
    if (board.won) return
    const next = sail(board.sea, state, k)
    if (typeof next === 'string') {
      warn(next)
      return
    }
    warn('')
    set(next.keys)
  }
  const undo = () => {
    set(keys.slice(0, -1))
    warn('')
  }
  const reset = () => {
    set(test.prefix)
    warn('')
  }
  useEffect(() => {
    container.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div
      className="gqa-hands"
      ref={container}
      tabIndex={-1}
      data-keys={state.keys}
      onKeyDown={e => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return
        const k = (
          {
            ArrowLeft: '<',
            ArrowRight: '>',
            KeyA: '<',
            KeyD: '>',
            KeyJ: 'J',
            KeyK: 'K',
            KeyF: 'F',
          } as Record<string, Helms>
        )[e.code]
        if (!k && !['KeyL', 'KeyR', 'Backspace'].includes(e.code)) return
        e.preventDefault()
        e.stopPropagation()
        if (e.repeat) return
        if (k) move(k)
        else if (e.code === 'KeyR') reset()
        else undo()
      }}
    >
      <div className="gqa-row">
        <button onClick={back}>
          <ArrowLeft />
          返回对照
        </button>
        <span>{Array.from(state.keys, helmKey).join('　') || '起点'}</span>
        <button onClick={() => hands(d, test, play)}>
          实机试玩
          <ArrowRight />
        </button>
      </div>
      <Film
        reel={reel}
        frame={reel.trace.length}
        label="亲手操舵"
        width={1024}
        options={{ hud: true, independent: true }}
      />
      <div className="gqa-controls" role="group" aria-label="操舵">
        {(['<', '>', 'J', 'K', 'F'] as Helms[]).map(k => (
          <button
            key={k}
            disabled={
              board.won ||
              (k === 'F' && state.keys.includes('F')) ||
              ((k === 'K' || k === 'F') && state.used >= fee(board.sea.phase))
            }
            onClick={() => move(k)}
            aria-label={words[k]}
            data-cast={k === 'F'}
            title={words[k]}
          >
            {helmKey(k)}
            {k !== '<' && k !== '>' && <span>{words[k]}</span>}
          </button>
        ))}
        <button disabled={!keys} onClick={undo} title="撤回一步" aria-label="撤回一步">
          <Undo2 />
        </button>
        <button onClick={reset} title="回到分岔" aria-label="回到分岔">
          <RotateCcw />
        </button>
      </div>
      <div className="gqa-note" role="status" data-warn={!!note}>
        {note ||
          (board.won
            ? '已到港，获得' + rewardNames[payout(state)] + '。撤回一步，试试另一种选择。'
            : seaStatus(board) + ' · ' + weaveHint(board))}
      </div>
    </div>
  )
}
// Both controllers start from the same board and prefix. Only one input changes.
// The right hand key is not sent to the control (which may not support F).
function Parallel({ a, b, test, play }: { a: Design; b: Design; test: Scenario; play: Props['play'] }) {
  const changed = test.prefix.length
  const own = test.dust[changed] === 'F' ? 'dust' : 'shield'
  const other = own === 'shield' ? 'dust' : 'shield'
  const step = 40
  const [manual, takeOver] = useState(false)
  const [future, follow] = useState(false)
  const effect = useMemo(() => (test.phase === 0 ? switchTest(b, 17, false, test) : undefined), [b, test])
  const reels = useMemo(
    () => [helmTake(a, test, test[other], step, 26), helmTake(b, test, test[own], step, 26)],
    [a, b, test, other, own],
  )
  const end = reels[0].trace.length
  const split = (changed + 1) * step + 22
  const time = useTransport(end, split, 0.8)
  if (future && effect)
    return <Consequence a={a} b={b} test={test} proof={effect} back={() => follow(false)} />
  if (manual) return <TakeOver test={test} d={b} back={() => takeOver(false)} play={play} />
  return (
    <section className="gqa-parallel" aria-label="单步平行试玩">
      <div className="gqa-row">
        <b>同图平行试玩</b>
        <span>
          第 {test.phase + 1} 段 · 只改第 {changed + 1} 步
        </span>
        <button
          onClick={() => {
            time.toggle(false)
            takeOver(true)
          }}
        >
          <Gamepad2 />
          接手这一步
        </button>
      </div>
      <div className="gqa-pair">
        {reels.map((reel, i) => {
          const path = i ? test[own] : test[other]
          const receipt = bow(reel.game.voyage!)
          return (
            <div key={i}>
              <div className="gqa-map">
                <Film
                  width={768}
                  reel={reel}
                  frame={time.t}
                  options={{ compact: true, hud: false }}
                  label={i ? '联动路线回放' : '原版路线回放'}
                />
              </div>
              <div className="gqa-path">
                <b>{i ? '候选' : '原版'}</b>
                <span>
                  {Array.from(path, (k, j) => (
                    <kbd
                      data-choice={changed === j}
                      key={j}
                      data-current={Math.floor(time.t / step) === j + 1}
                    >
                      {helmKey(k)}
                    </kbd>
                  ))}
                </span>
                <strong>{rewardNames[payout(receipt)]}</strong>
              </div>
            </div>
          )
        })}
      </div>
      <div className="gqa-scrub">
        <button
          onClick={() => {
            if (!time.play) time.seek(0)
            time.toggle(!time.play)
          }}
          aria-label={time.play ? '暂停回放' : '同步回放'}
        >
          {time.play ? <Pause /> : <Play />}
          {time.play ? '暂停' : '同步回放'}
        </button>
        <input
          aria-label="平行试玩进度"
          type="range"
          min={0}
          max={end}
          value={time.t}
          onChange={e => time.seek(+e.target.value)}
        />
        <button
          onClick={() => {
            time.toggle(false)
            time.seek(split)
          }}
        >
          看分岔
        </button>
        {effect?.changed && (
          <button
            className="gqa-follow"
            onClick={() => {
              time.toggle(false)
              follow(true)
            }}
          >
            看下一关
            <ArrowRight />
          </button>
        )}
      </div>
    </section>
  )
}

function Diff({ base, candidate, phase }: { base: Counts; candidate: Counts; phase: string }) {
  return (
    <div className="gqa-metrics">
      <div>
        <span>提前取舍</span>
        <b>
          {base.forks} <ArrowRight /> {candidate.forks}
        </b>
        <small>共 {candidate.early} 个中途局面</small>
      </div>
      <div>
        <span>走偏后仍能到港</span>
        <b>
          {base.safe} <ArrowRight /> {candidate.safe}
        </b>
        <small>共 {candidate.slips} 次偏航</small>
      </div>
      <div>
        <span>盲按到港概率</span>
        <b>
          {chance(base.chance)} <ArrowRight /> {chance(candidate.chance)}
        </b>
        <small>
          {phase} · {candidate.boards} 张图
        </small>
      </div>
    </div>
  )
}
function Risk({ before, after, stress }: { before: Counts; after: Counts; stress?: Discovery['audit'] }) {
  const delta = (x: Counts, a: Counts) =>
    (x.chance > a.chance ? '+' : '') + ((x.chance - a.chance) / 100).toFixed(2)
  const share = (a: Counts) => (a.decisions ? (trapShare(a) * 100).toFixed(1) + '%' : '无记录')
  const wider = stress?.stress
  const plain = stress?.plain ?? before
  const warning = wider?.veto.length || trapShare(after) > 0.35 || after.chance - plain.chance > 200
  return (
    <details className="gqa-risk" data-warn={!!warning}>
      <summary>
        <span>联动后走死 {share(after)}</span>
        {wider ? (
          <span>
            另测 {wider.after.boards} 张图 · {wider.veto.length ? '有风险' : '未超限'}
          </span>
        ) : (
          <span>查看风险</span>
        )}
        <ChevronDown />
      </summary>
      <p>
        原本有解且能发动的 {after.decisions} 个局面中，有 {after.traps} 个发动后无法到港。
        {stress
          ? '盲按到港率相对四键基础版变化 ' +
            delta(after, plain) +
            ' 个百分点。复验上限分别为 35% 和增加 2 个百分点。'
          : '初筛要求走死占比不高于 28%，盲按到港率相比四键基础版增加不超过 1.75 个百分点。'}
      </p>
      {wider && (
        <p>
          额外抽检不参与选版。提前取舍 {wider.before.forks} → {wider.after.forks} 处，走死占比{' '}
          {share(wider.after)}，盲按到港率较四键基础版变化 {delta(wider.after, wider.plain)} 个百分点。
          {wider.veto.join('。')}
          {wider.veto.length ? '。建议扩大试玩范围。' : ''}
        </p>
      )}
    </details>
  )
}
function testOffer(test?: Scenario) {
  if (!test) return null
  const sequence = (keys: string) => Array.from(keys, helmKey).join(' ')
  const suffix = test.dust.slice(test.prefix.length + 1)
  return (
    <p>
      例如第 {test.lap + 1} 周目第 {test.phase + 1} 航段，先按 {sequence(test.prefix)}，最后都按{' '}
      {sequence(suffix)}。原版在这个局面无法只改中间一步切换奖励，候选能做到。
    </p>
  )
}
function Evidence({ r, index, report }: { r: Creation; index: number; report: ReturnType<typeof judge> }) {
  const { plan, plays } = r.discovery
  const audit = index === r.best ? r.discovery.audit : undefined
  const before = audit?.before || plan.original,
    after = audit?.after || plan.finalists[index - 1].counts
  const pairs = audit?.playback || plays[index - 1]
  const sample = plan.finalists[index - 1]
  const forecast = audit?.planning
  return (
    <>
      {forecast && (
        <details className="gqa-more">
          <summary>
            多想一步有用吗？<span>新增 {forecast.after.gained} 个可达目标</span>
            <ChevronDown />
          </summary>
          <p>
            从每个中途局面出发，分别指定带回星砂和护幕。三种策略各试 {forecast.before.tasks}{' '}
            次。只用可见的海图规划，每次执行一个动作。
          </p>
          <table>
            <thead>
              <tr>
                <th>指定奖励任务</th>
                <th>只看一步</th>
                <th>预看两步</th>
                <th>完整规划</th>
              </tr>
            </thead>
            <tbody>
              {(['before', 'after'] as const).map(k => (
                <tr key={k}>
                  <th>{k === 'before' ? '原版' : '候选'}</th>
                  <td>{forecast[k].one}</td>
                  <td>{forecast[k].two}</td>
                  <td>{forecast[k].full}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            新增目标中，有 {forecast.after.requiresPlanning} 个只看一步的策略没能完成。原有目标中，有{' '}
            {forecast.after.lostOne} 个用同样的一步策略会退步，完整规划失去 {forecast.after.lost} 个目标。
          </p>
          {audit && (
            <p>
              合并同图同一步、位置、惯性、灯数和变轨消耗都相同的历史后，共有 {audit.positions.before.states}{' '}
              个局面。有提前取舍的局面从 {audit.positions.before.distinctForks} 个变为{' '}
              {audit.positions.after.distinctForks} 个，其中后续至少还有两步相同的从{' '}
              {audit.positions.before.deep} 个变为 {audit.positions.after.deep} 个。
            </p>
          )}
          <p>此项独立观察不参与选版。脚本能规划出的机会，仍需玩家亲自发现。</p>
        </details>
      )}
      <details className="gqa-more">
        <summary>
          RSI 搜索过程
          <span>
            {plan.cycles.length} 代 · {plan.tried} 条规则
          </span>
          <ChevronDown />
        </summary>
        <p>
          在 {plan.original.boards}{' '}
          张开发图中寻找无法改变奖励的局面，反推触发条件、两船动作和下一步效果。按实际操作结果去重后，保留{' '}
          {plan.distinct} 种行为。
        </p>
        {plan.target && (
          <p>
            优先复现{pressureText(plan.target)}的选择。每代最多用 3
            个名额反推能改变奖励的动作，其他地图和复验要求不变。
          </p>
        )}
        {plan.cycles.some(x => x.cases) && (
          <p>在原有联动没有覆盖的局面里，逐一尝试双船动作和潮汐，用能换奖励或能脱困的组合推算触发条件。</p>
        )}
        {plan.retry && (
          <p>
            继承第 {plan.retry.from} 轮被初筛拦下的「{weaveName(plan.retry.parent)}」，这轮优先
            {goalText[plan.retry.goal]}。沿用开发图，重新抽取复验图。
          </p>
        )}
        <ol>
          {plan.cycles.map((step, i) => {
            const x = step.challenger
            return (
              <li key={i}>
                <b>{i + 1}</b>
                <div>
                  <strong>{goalText[step.goal]}</strong>
                  <small>
                    {step.cases ? '反推 ' + step.cases + ' 个局面 · ' : ''}
                    {x
                      ? (x.parent ? weaveName(x.parent) + ' → ' : '') +
                        weaveName(x.w) +
                        ' · ' +
                        x.forks +
                        ' 处取舍。' +
                        (x.reason || (x.kept ? '本代领先' : '保留上一代领先方案'))
                      : '本代没有产生新的可区分行为。'}
                  </small>
                </div>
              </li>
            )
          })}
        </ol>
        <p>
          开发图原有 {plan.original.forks} 处提前取舍。当前候选 {sample.counts.forks}{' '}
          处。最多三条规则进入整局初筛，提名后只复验一条。
        </p>
        <button
          onClick={() =>
            download(
              '玩法创造-第' + r.no + '轮.json',
              new Blob(
                [
                  JSON.stringify(
                    {
                      base: r.candidates[0].d,
                      round: r.no,
                      chosen: r.best,
                      accepted: r.accepted,
                      viewing: index,
                      ruleTest: {
                        control: fingerprint(r.candidates[0].d),
                        candidate: fingerprint(r.candidates[index].d),
                        ...blindReading(report),
                      },
                      decision: r.reason,
                      discovery: r.discovery,
                      bench: r.bench,
                    },
                    null,
                    2,
                  ),
                ],
                { type: 'application/json' },
              ),
            )
          }
        >
          <Download />
          下载本轮记录
        </button>
      </details>
      <details className="gqa-more">
        <summary>
          {audit ? '复验依据' : '初筛依据'}
          <span>{pairs.verified} 对按键已复现</span>
          <ChevronDown />
        </summary>
        <p>
          固定同一张地图和操作前缀，只改变一处按键，此后至少还有一步相同操作。两条路都能到港且带回不同奖励，才记为一处提前取舍。相同操作前缀只算一次。
        </p>
        <p>
          中途仍能选两种奖励的局面从 {before.flexible} 处变为 {after.flexible} 处。
          {audit ? '新增取舍 ' + audit.gained + ' 处，失去 ' + audit.lost + ' 处。' : ''} 本组为{' '}
          {pairs.executions} 条实机按键回放，不计作玩家投票。
        </p>
        <p>
          在原本有解且能发动的 {after.decisions} 个局面中，{after.priced}{' '}
          次发动后失去一种原有奖励。盲按用四键等概率，在随机一个非首步尝试联动。
        </p>
        {testOffer(pairs.example)}
        {pairs.future && (
          <p>
            另有 {pairs.future.pairs} 对首段航线适用于开门测试。每对使用 7 种停顿，共 {pairs.future.replays}{' '}
            次回放。其中 {pairs.future.flipped} 对随停顿长短改变了优势路线。其他航段只验证到港奖励。
          </p>
        )}
        {audit && (
          <p>
            整局复验通过 {r.check[0].clears} → {r.check[1]?.clears} 局，共 {r.check[0].played} 局。另有{' '}
            {r.sessions} 条原版玩家操作记录，失效 {r.broken} 条。
          </p>
        )}
        <p>
          想从自己走过的路线开始？在实机窗口独立试玩，按 P 暂停，在「反馈给
          RSI」选择「玩法深度」。下轮优先尝试你遇到的单一选择。
        </p>
        {r.candidates[index].blocked.length > 0 && <p>{r.candidates[index].blocked.join('。')}</p>}
      </details>
    </>
  )
}
function ruleSummary(d: Design) {
  const w = d.voyage!.weave!
  if (w.reef)
    return (
      '原有联动保持不变。遇礁且' +
      triggers[w.reef.when] +
      '时按 F，' +
      shiftText(w.reef) +
      '，' +
      tides[w.reef.tide] +
      '。仍消耗一次变轨。'
    )
  return w.otherwise
    ? '保留「' +
        clauseName(w) +
        '」。未满足「' +
        triggers[w.when] +
        '」时，' +
        weaveText(w.otherwise).replace('起航后，', '')
    : weaveText(w)
}
function question(r: Creation, index: number) {
  const w = r.candidates[0].d.voyage?.weave
  if (r.accepted === r.from)
    return '保留 ' + ver(r.from) + ' · ' + (r.best ? '复验未通过' : '本轮没有更稳妥的规则')
  if (w?.otherwise) return '联动将触礁时，还能换一条路吗？'
  if (w) return '保留「' + clauseName(w) + '」，还能在哪些局面增加选择？'
  const test = r.discovery.plays[index - 1].example
  if (test?.phase === 0 && r.discovery.plays[index - 1].future?.flipped)
    return '多带星砂，还是为下一关多留 2 秒？'
  return '同样的航线，只改一步就能换一种奖励吗？'
}
function Votes({
  title,
  report,
}: {
  title: string
  report: Pick<ReturnType<typeof judge>['all'], 'intent' | 'again' | 'preference'>
}) {
  return (
    <table>
      <thead>
        <tr>
          <th>{title}</th>
          <th>原版</th>
          <th>候选</th>
          <th>其他</th>
        </tr>
      </thead>
      <tbody>
        {(
          [
            ['更好玩', report.preference],
            ['想再玩', report.intent],
            ['实际加玩', report.again],
          ] as const
        ).map(([title, x]) => (
          <tr key={title}>
            <th>{title}</th>
            <td>{x.a}</td>
            <td>{x.b}</td>
            <td>{x.tie + x.skip + x.missing}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Trial({
  r,
  play,
  close,
  p,
  active,
}: {
  r: Creation
  p: Line
  play: Props['play']
  close: () => void
  active: boolean
}) {
  const w = useWorkshop()
  const [index, choose] = useState(r.best || 1)
  const c = r.candidates[index]
  const base = r.candidates[0].d
  const { plan, plays } = r.discovery
  const audit = index === r.best ? r.discovery.audit : undefined
  const test = plays[index - 1].example
  const pair = { a: base, b: c.d }
  const report = judge(pairReviews(p, pair))
  const verdict =
    report.call === 'b'
      ? '盲测支持候选'
      : report.call === 'a'
        ? '盲测支持原版'
        : report.n
          ? '偏好尚无定论'
          : '真人乐趣待验证'
  return (
    <>
      <p className="gqa-question">
        {active ? '' : '历史记录 · '}
        {question(r, index)}
      </p>
      <div className="gqa-tabs" role="group" aria-label="平行规则">
        {r.candidates.slice(1).map((item, i) => (
          <button aria-pressed={index === i + 1} key={i} onClick={() => choose(i + 1)}>
            <b>{letter(i + 1)}</b>
            <span>{item.name}</span>
            {r.best === i + 1 && r.accepted && r.accepted !== r.from ? <Check /> : null}
          </button>
        ))}
      </div>
      <p className="gqa-law">{ruleSummary(c.d)}</p>
      {plan.target && (
        <div className="gqa-note" data-warn={!plays[index - 1].addressed}>
          {pressureText(plan.target)}，
          {plays[index - 1].addressed
            ? '这条规则能换一种奖励。'
            : '这条规则还没有增加选择。回放展示其他局面。'}
        </div>
      )}
      {test ? (
        <Parallel key={index} a={base} b={c.d} test={test} play={play} />
      ) : (
        <p className="gqa-note">
          没有可复现的新增取舍。
          <button onClick={() => play({ title: c.name, d: c.d, hands: true, rehearsal: true })}>
            自行试玩
          </button>
        </p>
      )}
      <div className="gqa-result">
        <div className="gqa-row">
          <b>{audit ? '独立复验' : '开发图初筛'}</b>
          <span data-risk={!!c.blocked.length || !!(audit && r.gate === 'blocked')}>{label(r, index)}</span>
        </div>
        <Diff
          base={audit?.before || plan.original}
          candidate={audit?.after || plan.finalists[index - 1].counts}
          phase={audit ? '新图' : '开发图'}
        />
        <Risk
          before={plan.original}
          after={audit?.after || plan.finalists[index - 1].counts}
          stress={audit}
        />
        {(c.blocked.length > 0 || (audit && r.gate === 'blocked') || !r.best) && (
          <div className="gqa-note" data-warn>
            {c.blocked[0] || r.reason}
          </div>
        )}
        {audit && r.gate === 'human' && <p>{r.reason}</p>}
      </div>
      <div className="gqa-row gqa-human">
        <Heart />
        <b>{verdict}</b>
        <span>
          有效 {report.n} 份{report.returned > report.n ? ' / 收到 ' + report.returned + ' 份' : ''}
        </span>
        <button
          disabled={!!p.job}
          onClick={() => {
            close()
            w.chooseTest({ left: fingerprint(base), right: fingerprint(c.d) })
          }}
        >
          同图盲测
          <ArrowRight />
        </button>
      </div>
      {report.returned > 0 && (
        <details className="gqa-more gqa-ballots">
          <summary>
            这一对的盲测
            <span>
              {report.n} 份有效 / {report.returned} 份回收
            </span>
            <ChevronDown />
          </summary>
          <Votes
            title="体验到差异"
            report={{ preference: report.direct, intent: report.intent, again: report.again }}
          />
          <p>
            其他含平票、跳过或未答。另有 {report.unseen} 份未在两版都触发差异，{report.unnoticed}{' '}
            份没有感到区别，未计入表中。
          </p>
          <p>
            全部 {report.returned} 份回传中，原版有 {report.all.first} 份走到分歧，候选有 {report.all.second}{' '}
            份用出了变化。
          </p>
          {report.n !== report.returned && <Votes title="全部回传" report={report.all} />}
          {report.reasons.length > 0 && <p>{report.reasons.slice(0, 2).join('')}</p>}
        </details>
      )}
      {holding(r) && !p.job && (
        <div className="gqa-actions">
          <button onClick={() => w.update(x => decide(x, false))}>保留原版</button>
          {r.gate === 'ready' ? (
            <button className="gqa-main" onClick={() => w.update(x => decide(x, true))}>
              采纳 {r.candidates[r.best].name}
            </button>
          ) : (
            <button
              className="gqa-main"
              onClick={() => {
                close()
                w.reviewRound(r.no, 'depth', r.best)
              }}
            >
              复玩后决定
              <ArrowRight />
            </button>
          )}
        </div>
      )}
      <Evidence r={r} index={index} report={report} />
    </>
  )
}

import trials from './continuity75.json' with { type: 'json' }
import comparison from './discovery75b.json' with { type: 'json' }
import { course, observeRule } from './agency.ts'

function SingleStudy() {
  const x = comparison
  return (
    <>
      <p>
        独立实验，包含保留原版的项目。每组换用新种子，覆盖三种操舵与三种变轨。按相同前缀对比，额外要求后续两步以上相同的结果列在最后一栏。
      </p>
      <table>
        <thead>
          <tr>
            <th>规则来源</th>
            <th>通过外测</th>
            <th>提前取舍</th>
            <th>两步以上</th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ['original', '原版'],
              ['one', '随机一条'],
              ['random', '随机择优'],
              ['previous', '首版搜索'],
              ['guided', '当前搜索'],
            ] as const
          ).map(([k, name]) => (
            <tr key={k}>
              <th>{name}</th>
              <td>{k === 'original' ? '基准' : x[k].auditPassed + ' / ' + x.total}</td>
              <td>{x[k].forks}</td>
              <td>{x[k].deep}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        随机择优和当前搜索均完整测试 {x.budget} 个候选。当前搜索还会求解局部按键。每组比随机择优多{' '}
        {x.againstRanked.mean} 处提前取舍，配对重抽 95% 区间为 {x.againstRanked.interval.join(' 至 ')}。
      </p>
      <p>
        当前搜索采纳 {x.guided.accepted} 组，{x.guided.accepted - x.guided.auditPassed}{' '}
        组在外测图超限。首版搜索取舍更多，当前搜索通过外测的项目更多。脚本整局通关仍为 {x.guided.clears} /{' '}
        {x.guided.played}。这些结果不能判断真人偏好。
      </p>
    </>
  )
}

function Series() {
  const x = trials.multiple
  const y = trials.transfer
  const proof = x.comparisons.guidedRandom.distinctForks
  return (
    <>
      <p>
        {x.total} 组独立种子，最多连续 3 轮。合并重复历史后，共 {x.original.states.toLocaleString('zh-CN')}{' '}
        个不同局面。下表同时统计有提前取舍的局面、后续至少两步相同的局面和超限组数。
      </p>
      <table>
        <thead>
          <tr>
            <th>方法</th>
            <th>提前取舍</th>
            <th>两步以上</th>
            <th>超限</th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ['original', '原版'],
              ['random', '随机择优'],
              ['cover', '扩展搜索'],
              ['guided', '默认搜索'],
            ] as const
          ).map(([key, name]) => (
            <tr key={key}>
              <th>{name}</th>
              <td>{x[key].distinctForks}</td>
              <td>{x[key].deep}</td>
              <td>{key === 'original' ? '基准' : x[key].failed + ' 组'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        默认搜索在 {x.guided.changed} 组采用了新规则。对比随机择优，{proof.wins} 组取舍更多，{proof.losses}{' '}
        组更少，{x.total - proof.wins - proof.losses} 组持平。每组平均差 {proof.mean} 处，配对重抽 95% 区间为{' '}
        {proof.interval.join(' 至 ')}。新增 {x.guided.gained} 个完整规划可达目标，其中{' '}
        {x.guided.requiresPlanning} 个只看一步时没有完成。
      </p>
      <p>
        门槛以四键原版为基准。默认搜索在外测中有 {x.guided.failed}{' '}
        组超限，原因是盲按过易或联动后死路偏多。扩展搜索会额外反推未覆盖的局面，收益区间包含零，暂未替换默认搜索。
      </p>
      <p>
        另一批 {y.total} 组对照中，默认搜索的完整规划可达目标为 {y.guided.full} 个，低于随机择优的{' '}
        {y.random.full} 个。每轮完整测试的候选上限相同，实际计算量不同。结果仅适用于双船规则。
      </p>
    </>
  )
}
function FollowUps() {
  const { growth: x, retry: y, rescue: z } = trials
  return (
    <>
      <p>
        以下实验从已有规则的项目继续，同一行在相同新图上比较。旧航线改变指原本成功的输入失效或拿到不同奖励。
      </p>
      <table>
        <thead>
          <tr>
            <th>下一步</th>
            <th>组数</th>
            <th>净增取舍</th>
            <th>旧航线改变</th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ['改写原规则', x, x.replace],
              ['补充条件', x, x.extend],
              ['重写分支', z, z.rewrite],
              ['遇礁再变', z, z.rescue],
            ] as const
          ).map(([label, exp, arm]) => (
            <tr key={label}>
              <th>{label}</th>
              <td>{exp.total}</td>
              <td>+{arm.forks - exp.before.forks}</td>
              <td>{arm.changed}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        补充条件保住了 {x.routes.toLocaleString('zh-CN')} 条旧航线。第三条规则仅在原联动会触礁时发动，保住了{' '}
        {z.routes.toLocaleString('zh-CN')} 条旧航线。
      </p>
      <p>
        也有没奏效的尝试。在另一批 {y.total} 组测试中，从初筛失败方案继续修改和直接重搜得到相同结果，都改变了{' '}
        {y.feedback.changed} 条旧航线。
      </p>
    </>
  )
}
function FeedbackStudy() {
  const x = trials.feedback
  return (
    <>
      <p>
        用 {x.total} 条模拟航线检验定向修改。有 {x.targets}{' '}
        条能定位到缺少取舍的一步。只有修改后在那一步换一个动作，后续按键不变，且两种奖励均经实机回放确认，才算解决。
      </p>
      <table>
        <thead>
          <tr>
            <th>搜索</th>
            <th>解决局面</th>
            <th>外测取舍</th>
            <th>超限</th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ['通用', x.generic],
              ['定向', x.focused],
            ] as const
          ).map(([label, arm]) => (
            <tr key={label}>
              <th>{label}</th>
              <td>
                {arm.solved} / {x.targets}
              </td>
              <td>{arm.distinctForks}</td>
              <td>{arm.failed} 组</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        定向搜索比通用搜索多解决 {x.added} 处，另有 {x.lost} 处只有通用搜索解决了。在 {x.boards}{' '}
        张新图上，定向搜索的取舍总数少了 {x.generic.distinctForks - x.focused.distinctForks}{' '}
        处。模拟航线不计入真人盲测。
      </p>
    </>
  )
}
function Study() {
  const [part, set] = useState(0)
  const x = trials.multiple
  return (
    <details className="gqa-more gqa-study">
      <summary>
        跨海图外测<span>连续进化 · {x.total} 组</span>
        <ChevronDown />
      </summary>
      <div className="gqa-tabs" role="group" aria-label="对照实验">
        {['连续进化', '首次创造', '后续改法', '定向反馈'].map((title, i) => (
          <button aria-pressed={i === part} key={title} onClick={() => set(i)}>
            {title}
          </button>
        ))}
      </div>
      {part === 0 ? (
        <Series />
      ) : part === 1 ? (
        <SingleStudy />
      ) : part === 2 ? (
        <FollowUps />
      ) : (
        <FeedbackStudy />
      )}
      <button
        onClick={() =>
          download(
            '双船-外测汇总.json',
            new Blob([JSON.stringify({ single: comparison, ...trials }, null, 2)], {
              type: 'application/json',
            }),
          )
        }
      >
        <Download />
        下载实验汇总
      </button>
    </details>
  )
}

export function CreatePanel({ play, close, refine }: Props) {
  const w = useWorkshop()
  const { p, live } = w
  const rounds = p.rounds.filter((r): r is Creation => !!r.discovery)
  const [previous, view] = useState<number>()
  const r = rounds.find(row => row.no === previous) || rounds[0]
  const [budget, limit] = useState(1)
  const automatic = p.q.mode === 'auto'
  const request = () => {
    view(undefined)
    w.update(x => createMechanic(x, automatic ? budget : 1))
  }
  const denied = createIssue(p)
  const before = useMemo(
    () => (!r && p.d.voyage ? observeRule(course(p.d.voyage, [0]), p.d.voyage.weave).counts : undefined),
    [p.d, r],
  )
  const working = !!p.job
  const target = useMemo(
    () => (!working && !denied ? feedbackGoal(p.d, p.observed) : undefined),
    [working, denied, p.d, p.observed],
  )
  const issue = denied && !working && !(r && holding(r)) ? denied : ''
  const active = !!r && r.no === rounds[0].no
  return (
    <section className="gqa" aria-label="Benchmark 玩法创造">
      <div className="gqa-heading">
        <div className="gqa-row">
          <GitBranch />
          {rounds.length > 1 ? (
            <select value={r.no} aria-label="查看创造轮次" onChange={e => view(Number(e.target.value))}>
              {rounds.map(x => (
                <option key={x.no} value={x.no}>
                  第 {x.no} 轮 · {ver(x.from)} 基准
                </option>
              ))}
            </select>
          ) : (
            <strong>{r ? '第 ' + r.no + ' 轮 · ' + ver(r.from) + ' 基准' : '双船规则探索'}</strong>
          )}
          <small>本地搜索</small>
        </div>
        {!working && !(r && holding(r)) && (
          <div className="gqa-start">
            <button
              disabled={!!denied}
              onClick={request}
              className="gqa-main"
              title={denied || '以当前主线为基准，每轮重组并复验三代规则'}
            >
              <Sparkles />
              {automatic && budget > 1 ? '连跑 ' + budget + ' 轮' : r ? '再创造一轮' : '按评测创造玩法'}
            </button>
            {automatic && (
              <label title="自动进化轮数">
                <ChevronDown />
                <select
                  aria-label="自动进化轮数"
                  value={budget}
                  disabled={!!denied}
                  onChange={e => limit(+e.target.value)}
                >
                  <option value={1}>只跑一轮</option>
                  <option value={3}>最多 3 轮</option>
                  <option value={6}>最多 6 轮</option>
                </select>
              </label>
            )}
          </div>
        )}
        {working && (
          <button onClick={w.step}>
            <Pause />
            暂停
          </button>
        )}
      </div>
      {!working && !issue && automatic && budget > 1 && (
        <div className="gqa-note">每轮只合入通过复验的规则。复验退步或连续两轮初筛无进展时提前停止。</div>
      )}
      {working && (
        <div className="gqa-note" role="status">
          {live?.n && live.total > 1 ? '第 ' + live.n + ' / ' + live.total + ' 轮 · ' : ''}
          {live?.status || '正在准备同图对照…'}
        </div>
      )}
      {target && (
        <div className="gqa-note">已复现试玩反馈。下一轮优先研究{pressureText(target)}还能怎么选。</div>
      )}
      {issue && (
        <div className="gqa-note" role="status">
          {issue}
        </div>
      )}
      {r ? (
        <div key={r.no} className="gqa-trial">
          {r.candidates.length > 1 ? (
            <Trial active={active} r={r} p={p} close={close} play={play} />
          ) : (
            <p>本轮测试了 {r.discovery.plan.tried} 条规则，所有可观察行为都与现有玩法重复。保留当前版。</p>
          )}
        </div>
      ) : (
        before && (
          <div className="gqa-intro">
            <h3>让一次操舵，改变之后的选择</h3>
            <p>
              这三段有 {before.early} 个中途局面，其中 {before.forks} 个能在后续操作相同时改变奖励。AI
              设计师将从剩下的局面反推新规则。
            </p>
            <ol>
              <li>保留原图和奖励，重组双船动作</li>
              <li>三代平行试玩，比较取舍、偏航和死路</li>
              <li>只让领先方案进入新图，复验不过就保留原版</li>
            </ol>
            <p>
              {p.q.mode === 'auto' ? '全自动模式会合入通过复验的方案。' : '通过复验后，由你决定是否采用。'}
              真人偏好通过单独盲测验证。
            </p>
          </div>
        )
      )}
      <Study />
      <button className="gqa-refine" onClick={refine}>
        查看原型复测
        <ArrowRight />
      </button>
    </section>
  )
}
