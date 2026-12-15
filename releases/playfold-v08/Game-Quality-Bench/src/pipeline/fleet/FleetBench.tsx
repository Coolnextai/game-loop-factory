import type { FleetAudit } from '../../../fleet/src/audit.ts'
import { readDuel } from '../../../fleet/src/duel.ts'
import { runStats } from '../../../fleet/src/duelBench.ts'
import { ReviewPanel } from './ReviewPanel.tsx'
import type { Ratings } from '../bench/review.ts'
import { useMemo, useState } from 'react'
import { ArrowRight, ChevronDown, Download, Play, Repeat2 } from 'lucide-react'
import { Btn } from '../../components/ui.tsx'
import { quality, verifyRound, summary, aims, type Focus } from '../bench/fleet.ts'
import { labels as domains, verdicts } from '../bench/report.ts'
import { CIRCUITS, contracts, replayPort, verdict } from '../../../fleet/src/harbor.ts'
import { economical, current, edition, type FleetProject, type Inspections } from './record.ts'
import { labels, type Spec, target } from '../../../fleet/src/rules.ts'
export function receipt(p: FleetProject, wide?: FleetAudit) {
  const d = current(p),
    key = edition(d)
  const q = quality(
    d,
    [...p.devices].reverse().find(x => x.run === key),
    p.reviews[key],
    wide,
  )
  const inspections = p.inspections?.[key]
  if (inspections && p.reviews[key]?.evidence?.trim()) {
    for (const k of ['visual', 'audio'] as const) {
      if (inspections[k] === undefined) continue
      const f = q.findings[k]
      const pass = !!inspections[k] && f.state !== 'fail'
      f.state = pass ? 'pass' : 'fail'
      f.source = '本版人工复核'
      f.summary = (k === 'visual' ? '画面' : '声音') + (pass ? '复核通过' : '需调整')
      f.facts.push('详见本次「独立试玩与人工验收」的证据记录。')
    }
  }
  const costs = p.costs?.find(c => c.run === key)
  if (costs) {
    const ready = economical(costs)
    q.findings.production = {
      state: ready ? 'pass' : costs.checked ? 'fail' : 'pending',
      summary: ready ? '复做在预算内' : costs.checked ? '复做超预算' : '待确认同品质',
      source: '用户录入的复做记录',
      facts: [
        costs.note,
        '单段预算 ' + costs.budget + '。首段 ' + costs.first + '，复做 ' + costs.repeat + '。',
        '首段 ' + costs.hours + ' 小时，复做 ' + costs.hoursRepeat + ' 小时。',
      ],
    }
  }
  const duels = (p.duels || [])
    .filter(x => x.run === key)
    .map(x => {
      const s = readDuel({ ...d, hard: x.hard }, x.tape)
      return { ...x, ...runStats(s), fps: Math.round((x.frames * 10) / x.seconds) / 10 }
    })
  const recent = duels.at(-1)
  if (recent) {
    q.findings.engineering.facts.push(
      '近舰交锋 · ' +
        recent.renderer +
        ' · 最近一局 ' +
        recent.fps +
        ' FPS · P95 帧间隔 ' +
        Math.round(recent.p95ms * 10) / 10 +
        ' ms。',
    )
    if (recent.frames >= 120 && (recent.fps < 30 || recent.p95ms > 50)) q.findings.engineering.state = 'fail'
  }
  const passages = (p.passages || [])
    .filter(x => x.run === key)
    .map(x => {
      const t = replayPort(d, x.tape)
      return {
        ...x,
        ...verdict(t),
        crew: t.crew,
        archive: t.archive,
        goal: t.goal,
        fps: Math.round((x.frames * 10) / x.seconds) / 10,
      }
    })
  const last = passages.at(-1)
  if (last) {
    q.findings.engineering.facts.push(
      '回声港 · ' +
        last.renderer +
        ' · 最近一局 ' +
        last.fps +
        ' FPS · ' +
        last.frames +
        ' 帧。P95 帧间隔 ' +
        last.p95ms +
        ' ms，超过 50 ms 的有 ' +
        last.over50 +
        ' 帧。',
    )
    if (last.frames >= 120 && (last.fps < 30 || last.p95ms > 50)) q.findings.engineering.state = 'fail'
  }
  return {
    ...q,
    costs,
    passages,
    duels,
    inspections,
    ratings: p.reviews[key] || {},
    endings: (p.endings ?? []).filter(e => e.run === key),
    project: p.q.title,
    edition: key,
    round: p.rounds.length ? verifyRound(p.rounds.at(-1)!) : null,
  }
}
type Props = {
  p: FleetProject
  save: () => void
  apply: (d: Spec) => void
  tryIt: (d: Spec) => void
  step: (v: Focus) => void
  wide?: FleetAudit
  audit: () => void
  auditing: boolean
  review: (r: Ratings, c: Inspections) => boolean
  playPort: () => void
  playDuel?: () => void
  evolve: () => void
}
export function FleetBench({
  p,
  apply,
  save,
  step,
  tryIt,
  playPort,
  playDuel,
  evolve,
  review,
  wide,
  audit,
  auditing,
}: Props) {
  const d = current(p)
  const [i, set] = useState(-1)
  const selected = i >= 0 ? (p.rounds[i] ?? p.rounds.at(-1)) : p.rounds.at(-1)
  const report = useMemo(() => receipt(p, wide), [p, wide])
  const r = selected && verifyRound(selected)
  const different = r && selected && r.top !== d.mechanic
  const [focus, aim] = useState<Focus>('survival')
  return (
    <article className="bw-bench">
      <div className="bw-intro">
        <div>
          <h2>游戏质量 Bench</h2>
          <p>
            V{String(p.active + 1).padStart(2, '0')} · {labels[d.mechanic]} · 目标 {target(d)} 艘 ·{' '}
            {d.hard ? '绝境' : '标准'}
          </p>
        </div>
        <Btn icon={<Download />} disabled={auditing} onClick={save}>
          导出证据
        </Btn>
      </div>
      {(d.harbor || d.duel) && (
        <div className="bf-audit">
          <div>
            <b>{wide ? '独立复验完成' : auditing ? '独立复验中' : '快速检查'}</b>
            <span>
              {d.duel
                ? wide
                  ? '已按 256 条航线配对复验近舰交锋、战役' + (d.harbor ? '和回声港。' : '。')
                  : '交锋先测 10 条航线。独立复验使用另一批航线，逐一重放输入。'
                : wide
                  ? '按 256 条航线复验战役和进港任务，含 768 组接驳记录。'
                  : '进港任务先测 24 条航线。独立复验使用另一批航线，约需几秒。'}
            </span>
          </div>
          <Btn disabled={auditing} icon={<Repeat2 />} onClick={audit}>
            {wide ? '重新复验' : auditing ? '正在复验…' : '复验 256 条航线'}
          </Btn>
        </div>
      )}
      <div className="bw-checks">
        {report.domains.map(k => {
          const f = report.findings[k]
          return (
            <details key={k}>
              <summary>
                <strong>{domains[k]}</strong>
                <span className={'bw-tone ' + f.state}>{verdicts[f.state]}</span>
                <ChevronDown />
              </summary>
              <div>{f.summary}</div>
              <p>{f.source}</p>
              {f.facts.map(t => (
                <p key={t}>{t}</p>
              ))}
            </details>
          )
        })}
      </div>
      <ReviewPanel p={p} key={edition(d)} save={review} />
      {report.duel && (
        <section className="bw-evidence bf-compare bf-close-report">
          <header>
            <h3>近舰交锋 · 回波与联动</h3>
            <span className="bw-muted">
              {report.duel.n} 条航线 × {report.duel.policies.length} 种策略
            </span>
          </header>
          <p>
            相同航线和输入频率下，分别禁用回波、联动与侧闪。通关要存活并救回至少三舱。全收集要求同时救回六舱、带回三份航迹。
          </p>
          <div className="bw-table">
            <table>
              <thead>
                <tr>
                  <th>操舰策略</th>
                  <th>通关率</th>
                  <th>全收集</th>
                  <th>平均救援</th>
                  <th>平均航迹</th>
                  <th>剩余船体</th>
                  <th>全收集用时</th>
                </tr>
              </thead>
              <tbody>
                {report.duel.policies.map(x => (
                  <tr key={x.id}>
                    <td>{x.title}</td>
                    <td>{x.rate}%</td>
                    <td>{x.exact}%</td>
                    <td>{x.crew} 舱</td>
                    <td>{x.records} 份</td>
                    <td>{x.hp} 格</td>
                    <td>{x.meanSeconds === null ? '—' : x.meanSeconds + ' s'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            相对保留蓄能自修，联动让 {report.duel.link.gain} 局由败转胜，{report.duel.link.loss}{' '}
            局由胜转败。全收集通关率变化 {report.duel.link.completePoints} 个百分点。
          </p>
          <p>
            以回波与联动为基准，迎向水滴借尾流截获航迹，全收集率变化 {report.duel.slip.completePoints}{' '}
            个百分点。改用尾流破障，平均救援变化 {report.duel.cut.crew} 舱。两条路线均有撞击风险。
          </p>
          <details>
            <summary>逐项核对策略差异与输入回放</summary>
            <div className="bw-table">
              <table>
                <thead>
                  <tr>
                    <th>对照项</th>
                    <th>通关变化</th>
                    <th>95% 区间</th>
                    <th>全收集变化</th>
                    <th>95% 区间</th>
                    <th>结果有变化</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    report.duel.guard,
                    report.duel.link,
                    report.duel.dash,
                    report.duel.slip,
                    report.duel.cut,
                  ].map((q, i) => (
                    <tr key={q.left + q.right}>
                      <td>{['启用回波', '启用联动', '启用侧闪', '尾流截获', '尾流破障'][i]}</td>
                      <td>{q.points} 个百分点</td>
                      <td>{q.interval.join(' 至 ')}</td>
                      <td>{q.completePoints} 个百分点</td>
                      <td>{q.completeInterval.join(' 至 ')}</td>
                      <td>{q.flips} 局</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              全收集用时只统计全收集且存活的局，按模拟时钟算至最后一项入手，不含暂停、慢镜头或选择供能的时间。前三行在同一种操舰逻辑下逐项开关能力，后两行把迎向水滴与常规避让作比较。脚本以
              12 至 36 帧为基准间隔做决策。按航线配对重采样 600
              次，区间单位为百分点。接回数、航迹数、胜负任一不同均算结果有变化。输入和结局复现{' '}
              {report.duel.stable} / {report.duel.total} 次。{report.duel.reasons.join('。')}
            </p>
          </details>
          <p>
            当前版本已记录 {report.duels.length} 局交互试玩。
            {report.duels.length > 0 &&
              report.duels.slice(-1).map(x => (
                <span key="recent">
                  最近一局接回 {x.crew} 舱，航迹 {x.records} 份，完美回波 {x.parries} 次，极限侧闪 {x.perfect}{' '}
                  次，联动破障 {x.links} 次，远传 {x.uploads} 次。{x.fps} FPS。
                </span>
              ))}
            脚本对照不能替代玩家对乐趣的评价。
          </p>
          {playDuel && (
            <Btn icon={<Play />} onClick={playDuel}>
              试玩近舰交锋
            </Btn>
          )}
        </section>
      )}
      {report.campaign?.bridge && (
        <section className="bw-evidence bf-compare">
          <header>
            <h3>舰桥调度 · 保留回响还是提前分配</h3>
            <span className="bw-muted">{report.campaign.count} 条配对航线</span>
          </header>
          <p>以保留回响为基线，同一航线与反应间隔下，只改变调度方式。幻影单独统计，不折算为生还舰数。</p>
          <div className="bw-table">
            <table>
              <thead>
                <tr>
                  <th>方案</th>
                  <th>生还均差</th>
                  <th>增 / 平 / 减</th>
                  <th>多带幻影</th>
                </tr>
              </thead>
              <tbody>
                {report.campaign.bridge.stats.map(x => (
                  <tr key={x.key}>
                    <td>{{ bond: '编队结对', replenish: '补充指令', store: '储备幻影' }[x.key]}</td>
                    <td>
                      {x.mean > 0 ? '+' : ''}
                      {x.mean} 艘
                    </td>
                    <td>
                      {x.increased} / {x.unchanged} / {x.reduced}
                    </td>
                    <td>{x.extra} 局</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            按 E 暂停指挥。每四波可调度一次，每次消耗两格回响。
            {report.campaign.bridge.stable ? '所有指令日志复现一致。' : '指令复现有偏差，需排查。'}
          </p>
        </section>
      )}
      {report.port && (
        <section className="bw-evidence bf-compare">
          <header>
            <h3>回声港 · 决策深度</h3>
            <span className="bw-muted">{report.port.test.length} 条留出航线 × 3 种任务</span>
          </header>
          <p>
            {d.concise ? '当前已隐藏预告，试玩时请参考「只看当前站」。' : ''}每组从 3 格电量、1
            个接头开始。航门、任务、飞行速度一致，只改变决策方式。达标需同时接足乘员并送达记录。
          </p>
          <div className="bf-metrics">
            {report.port.policies.map(v => (
              <div key={v.id}>
                <span>{v.name}</span>
                <i>
                  <i style={{ width: v.rate + '%' }} />
                </i>
                <b>
                  {v.wins} / {report.port!.base.n}
                </b>
                <small>{v.rate}%</small>
              </div>
            ))}
          </div>
          <p>
            允许双接后，{report.port.base.live} 局由败转胜，{report.port.base.lost} 局由胜转败。把起始资源改为
            5 格电、2 个接头，改善 {report.port.supported} 局，退步 {report.port.harmed} 局。
          </p>
          <p>
            全图可达性搜索发现 {report.port.impossible} 组无解。按原始输入复现 {report.port.base.replays} /{' '}
            {report.port.base.n} 组。脚本结果只反映策略差异，玩家是否愿意重玩仍待验证。
          </p>
          <details>
            <summary>查看供电规则对照与反例</summary>
            <p>
              先用 {report.port.train.length} 条独立训练航线选候选，再在留出集做配对复验。只按训练集排序。
            </p>
            <p>
              {CIRCUITS[report.port.base.grid]} {report.port.base.rate}% → {CIRCUITS[report.port.alt.grid]}{' '}
              {report.port.alt.rate}%。改善 {report.port.gained} 局，退步 {report.port.lost} 局。
            </p>
            <p>
              按航线整组抽样 2,000 次，估计达标率差值的 95% 区间。三种任务共享一条航线，不能当作三个独立样本。
            </p>
            <div className="bw-table">
              <table>
                <thead>
                  <tr>
                    <th>对照</th>
                    <th>差值</th>
                    <th>区间（百分点）</th>
                  </tr>
                </thead>
                <tbody>
                  {(['preview', 'pair', 'rule'] as const).map((k, i) => {
                    const stat = report.port!.interval[k]
                    return (
                      <tr key={k}>
                        <td>{['预看下一站', '启用双接', '替换供电规则'][i]}</td>
                        <td>
                          {stat.pp > 0 ? '+' : ''}
                          {stat.pp}
                        </td>
                        <td>
                          {stat.low} 至 {stat.high}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p>
              {report.port.adopt
                ? '候选通过自动复验。'
                : '保留当前版本。' + report.port.veto.join('，') + '。'}
            </p>
            {Object.entries(report.port.examples).map(
              ([k, v]) =>
                v && (
                  <p key={k}>
                    {
                      (
                        { gain: '改善', loss: '退步', link: '双接生效', impossible: '无解' } as Record<
                          string,
                          string
                        >
                      )[k]
                    }{' '}
                    · {v.seed} · {contracts[v.contract]}
                    <br />
                    当前　{v.current.path}
                    <br />
                    {k === 'link' ? '禁用　' + v.solo.path : '候选　' + v.other.path}
                  </p>
                ),
            )}
          </details>
          <div className="bf-data">
            <b>当前版本的交互试玩 · {report.passages.length} 局</b>
            {report.passages.length > 0 && (
              <span>
                双线达标 {report.passages.filter(x => x.clear).length} 局 · 最近 {report.passages.at(-1)?.fps}{' '}
                FPS
              </span>
            )}
          </div>
          <div className="bf-try">
            <Btn icon={<Play />} onClick={playPort}>
              试玩回声港
            </Btn>
            <Btn icon={<Repeat2 />} onClick={evolve}>
              内容 RSI
            </Btn>
          </div>
        </section>
      )}
      {report.campaign && (
        <section className="bw-evidence bw-chapter-report">
          <header>
            <h3>三章战役复测</h3>
            <span className="bw-muted">每段 {report.campaign.count} 条航线</span>
          </header>
          <table>
            <thead>
              <tr>
                <th>驾驶段</th>
                <th>全航标</th>
                <th>仅巡航达标</th>
                <th>空操作达标</th>
                <th>均时</th>
              </tr>
            </thead>
            <tbody>
              {report.campaign.plan.map(x => (
                <tr key={x.id}>
                  <th>{{ contact: '近距接触', return: '折返救援', carry: '送出记录' }[x.id]}</th>
                  <td>
                    {x.all} / {x.n}
                  </td>
                  <td>{x.cruise}</td>
                  <td>{x.idle}</td>
                  <td>{x.seconds.toFixed(1)} s</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            飞行回放 {report.campaign.steady}/{report.campaign.count * 3}　·　结局存档复现{' '}
            {report.campaign.loaded}/{report.campaign.count * 4}
          </p>
          {report.campaign.tradeoffs && (
            <details>
              <summary>预撤一队能多救多少艘？</summary>
              <p>
                同一组航线，带齐校准和镜面样本，保留原散阵方式。比较预撤第九波首个目标与保留全阵的结果。该队在预撤前已失联的航线不参与比较。
              </p>
              <table>
                <thead>
                  <tr>
                    <th>指挥策略</th>
                    <th>更多</th>
                    <th>更少</th>
                    <th>相同</th>
                    <th>平均差</th>
                  </tr>
                </thead>
                <tbody>
                  {report.campaign.tradeoffs.map(x => (
                    <tr key={x.style}>
                      <th>
                        {{ early: '见警就散', reserve: '留给连击', focus: '临界指挥' }[x.style]} ·{' '}
                        {x.eligible} 局
                      </th>
                      <td>{x.gained}</td>
                      <td>{x.lost}</td>
                      <td>{x.unchanged}</td>
                      <td>
                        {x.mean > 0 ? '+' : ''}
                        {x.mean} 艘
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {report.campaign.plan
                .filter(x => x.id !== 'contact')
                .map(x => (
                  <p key={x.id}>
                    {x.id === 'carry' ? '全程高速接力' : '全程共速接应'}　通用推进 {x.uniform}{' '}
                    轮　·　按任务调整推进 {x.mastery} 轮
                  </p>
                ))}
            </details>
          )}
          {report.campaign.counter && (
            <details>
              <summary>反制智子能省几条指令？</summary>
              <p>
                两组都在青区中心后 80
                毫秒校时。对照组只能辨认目标，实验组还能引开一次突袭。同一批航线，保留原阵，校准三次且取得样本。指令只计主动散阵，生还差按舰队指挥结束时计算。
              </p>
              <div className="bw-table">
                <table>
                  <thead>
                    <tr>
                      <th>策略 · 操作间隔</th>
                      <th>均省指令</th>
                      <th>多救</th>
                      <th>少救</th>
                      <th>持平</th>
                      <th>生还差</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.campaign.counter.map(x => (
                      <tr key={x.interval}>
                        <th>
                          {x.style === 'focus' ? '临界指挥' : '留给连击'} · {x.interval} s
                        </th>
                        <td>{x.saved} 条</td>
                        <td>{x.gained} 局</td>
                        <td>{x.lost} 局</td>
                        <td>{x.unchanged} 局</td>
                        <td>
                          {x.mean > 0 ? '+' : ''}
                          {x.mean} 艘
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                每种策略各 {report.campaign.count}{' '}
                对。指令和回响的消耗会影响后续几波，省下指令也可能少救船。脚本结果不能代替玩家对乐趣的判断。
              </p>
            </details>
          )}
          {report.campaign.pursuit && (
            <details>
              <summary>撤离时，能躲开水滴的两次折返吗？</summary>
              <p>每条路线用相同的光环、碎片与初始推进能量。只计算躲过两次追击并抵达终点的局数。</p>
              <table>
                <thead>
                  <tr>
                    <th>路线</th>
                    <th>只追光环</th>
                    <th>手动变轨</th>
                    {d.counter && <th>两枚幻影</th>}
                  </tr>
                </thead>
                <tbody>
                  {report.campaign.pursuit.map(x => (
                    <tr key={x.id}>
                      <th>{x.id === 'carry' ? '送信' : '救援'}</th>
                      <td>
                        {x.straight} / {x.routes}
                      </td>
                      <td>
                        {x.manual} / {x.routes}
                      </td>
                      {d.counter && (
                        <td>
                          {x.decoy} / {x.routes}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                手动变轨由脚本模拟上下移动，不消耗幻影。
                {d.counter
                  ? '幻影组单独提供两次机会。另做整局回放，按实际反制成功次数结算，重载时核对库存和操作结果。'
                  : ''}
              </p>
            </details>
          )}
          {report.endings.length > 0 && (
            <p>
              本版最近一次战役　{report.endings.at(-1)?.route === 'return' ? '折返救援' : '送出记录'}　·　撤离{' '}
              {report.endings.at(-1)?.left} 艘
            </p>
          )}
          <details>
            <summary>驾驶与分支评测口径</summary>
            <p>
              同一路线测试主动推进、只转向和空操作。全航标要求到达终点且未漏环，达标要求至少三环且到达终点。另跑两种指挥方式与两条撤离线的四种组合，重载存档核对生还数、接应数与结局。自动脚本不计入玩家偏好。
            </p>
          </details>
        </section>
      )}
      {r && selected && (
        <section className="bw-evidence">
          <header>
            <h3>平行试玩与复验</h3>
            <select
              aria-label="评测轮次"
              value={selected.id}
              onChange={e => set(p.rounds.findIndex(x => x.id === Number(e.target.value)))}
            >
              {p.rounds.map(x => (
                <option value={x.id} key={x.id}>
                  第 {x.id} 轮 · {aims[x.focus]}
                </option>
              ))}
            </select>
          </header>
          <p>{r.train.length} 条探索航线，按同一批脚本择优。表中为每种策略的平均生还数。</p>
          <div className="bw-table">
            <table>
              <thead>
                <tr>
                  <th>规则</th>
                  <th>盲目散阵</th>
                  <th>见警就散</th>
                  <th>留给连击</th>
                  <th>临界指挥</th>
                  <th>白模</th>
                </tr>
              </thead>
              <tbody>
                {r.race.map(x => (
                  <tr key={x.mechanic} className={x.mechanic === r.top ? 'bw-winner' : ''}>
                    <th>
                      {labels[x.mechanic]}
                      {x.mechanic === r.top && ' · 首选'}
                    </th>
                    <td>{x.panic.avg}</td>
                    <td>{x.early.avg}</td>
                    <td>{x.reserve.avg}</td>
                    <td>{x.focus.avg}</td>
                    <td>
                      <button
                        aria-label={'试玩' + labels[x.mechanic]}
                        onClick={() => tryIt({ ...selected.from, mechanic: x.mechanic })}
                      >
                        <Play />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h4>
            {labels[selected.from.mechanic]} <ArrowRight /> {labels[r.top]}
          </h4>
          <p>
            {summary(r).replace(/^采用/, '推荐')} 新增过关 {r.gained} 局，新增失败 {r.lost.length} 局。
          </p>
          {different && r.keep && (
            <Btn kind="tint" onClick={() => apply({ ...d, mechanic: r.top })}>
              将候选保存为新版本
            </Btn>
          )}
          <details>
            <summary>查看口径与复测门槛</summary>
            <p>
              探索与复验分组固定，原版和首选使用相同航线。复验按 5
              种脚本逐一重放，检查损失、时间与结果。临界指挥必须全部达标，静默及乱点不能过关。保留策略退步最多
              1 局，熟练策略平均生还退步不超过 85 艘。收益没有复现则保留原版。
            </p>
            <p>自动结果只评价具体策略与当前版本。独立评审与玩家意愿需另采集。</p>
            {report.gates.map(([id, title]) => (
              <p key={id}>
                {id}　{title}
              </p>
            ))}
          </details>
        </section>
      )}
      <section className="bw-next">
        <div>
          <h3>下一轮 RSI</h3>
          <p>候选先探索，再用未参与排序的路线复验。</p>
        </div>
        <select aria-label="优化方向" value={focus} onChange={e => aim(e.target.value as Focus)}>
          {(Object.keys(aims) as Focus[]).map(k => (
            <option key={k} value={k}>
              {aims[k]}
            </option>
          ))}
        </select>
        <Btn
          kind="primary"
          icon={<Repeat2 />}
          onClick={() => {
            set(-1)
            step(focus)
          }}
        >
          进化一轮
        </Btn>
      </section>
    </article>
  )
}
