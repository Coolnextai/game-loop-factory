import { useMemo, useState } from 'react'
import { ArrowRight, ChevronDown, Download, Play, Repeat2 } from 'lucide-react'
import { Btn } from '../../components/ui.tsx'
import { quality, verifyRound, summary, aims, type Focus } from '../bench/fleet.ts'
import { labels as domains, verdicts } from '../bench/report.ts'
import { current, edition, type FleetProject } from './record.ts'
import { labels, type Spec, target } from '../../../fleet/src/rules.ts'
export function receipt(p: FleetProject) {
  const d = current(p),
    key = edition(d)
  const q = quality(
    d,
    [...p.devices].reverse().find(x => x.run === key),
    p.reviews[key],
  )
  return {
    ...q,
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
}
export function FleetBench({ p, apply, save, step, tryIt }: Props) {
  const d = current(p)
  const [i, set] = useState(-1)
  const selected = i >= 0 ? (p.rounds[i] ?? p.rounds.at(-1)) : p.rounds.at(-1)
  const report = useMemo(() => receipt(p), [p])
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
        <Btn icon={<Download />} onClick={save}>
          导出证据
        </Btn>
      </div>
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
