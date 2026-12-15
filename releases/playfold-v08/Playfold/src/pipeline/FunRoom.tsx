import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Download,
  FileInput,
  FlaskConical,
  HeartPulse,
  Play,
  Repeat2,
  Users,
  X,
} from 'lucide-react'
import { Btn, message } from '../components/ui.tsx'
import { download } from '../delivery.ts'
import { useStudio } from '../studio.tsx'
import { type Design, axes, fingerprint } from '../tide/design.ts'
import { type TestPair, type Sheet, isReturnTrial } from '../tide/survey.ts'
import { SurveyPlayer } from '../tide/SurveyPlayer.tsx'
import { acceptSurvey, complete, pending } from './line.ts'
import { ReplicationPanel } from './ReplicationPanel.tsx'
import { planOf } from './replication.ts'
import { shareComparison } from './release.ts'
import { useWorkshop } from './context.tsx'
import { testsOf, resolveTest, trialSummary, testFacts } from './experiments.ts'
import {
  learn,
  leastLabels,
  leastPairs,
  verified,
  designs,
  pairReviews,
  judge,
  synopsis,
  minDirect,
  minOrder,
  minAgain,
  playerDirection,
} from './enjoy.ts'
import { voyageStudy } from '../tide/voyage.ts'
import { designControl, hypothesis, recordControl } from './hypothesis.ts'
import { practice } from './practice.ts'
import { flightStudy } from '../tide/aerobatics.ts'
type Report = ReturnType<typeof judge>
type Model = ReturnType<typeof learn>
const pct = (k: number) => (k * 100).toFixed(0) + '%'
const filename = (t: string) => t.replace(/[\\/:*?"<>|]/g, '-').slice(0, 48)
function Interactive({ pair, save, close }: { pair: TestPair; save: (s: Sheet) => void; close: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prior = document.querySelector<HTMLElement>('.pf-shell')
    if (prior) prior.inert = true
    const key = (e: KeyboardEvent) => {
      if (root.current?.querySelector('.td-player')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        close()
      }
    }
    window.addEventListener('keydown', key, true)
    root.current?.focus()
    return () => {
      if (prior) prior.inert = false
      window.removeEventListener('keydown', key, true)
    }
  }, [close])
  return createPortal(
    <div
      className="iv-overlay"
      tabIndex={-1}
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label="本地双版盲测"
    >
      <button className="iv-close" aria-label="退出整场盲测" onClick={close}>
        <X />
      </button>
      <SurveyPlayer pair={pair} submit={save} />
    </div>,
    document.body,
  )
}
function VoteRow({ title, row, replay = false }: { title: string; row: Report['direct']; replay?: boolean }) {
  const all = row.a + row.b + row.skip + row.tie + row.missing
  const n = Math.max(1, all)
  return (
    <div className="iv-vote">
      <div>
        <strong>{title}</strong>
        <span>
          {row.a} 左　{row.b} 右　{replay ? row.skip + ' 不加玩' : row.tie + ' 持平'}　{row.missing} 缺失
        </span>
      </div>
      <div className="iv-rule">
        <i style={{ width: pct(row.a / n) }} />
        <i style={{ width: pct(row.b / n) }} />
        <i style={{ width: pct((row.tie + row.skip) / n) }} />
      </div>
      <small>
        {row.valid
          ? '右版占明确选择的 ' +
            pct(row.b / row.valid) +
            '，95% 区间 ' +
            pct(row.interval[0]) +
            ' 至 ' +
            pct(row.interval[1])
          : all
            ? '没有明确选择'
            : '等待答卷'}
      </small>
    </div>
  )
}
function Human({ r }: { r: Report }) {
  return (
    <div className="iv-evidence">
      <div className="iv-sub">
        <h2>
          <Users />
          玩家证据
        </h2>
        <span>{r.n} 份已核验</span>
      </div>
      <VoteRow row={r.direct} title="更有趣" />
      <VoteRow row={r.intent} title="想再玩" />
      <VoteRow row={r.again} title="实际加玩" replay />
      {(r.a.felt > 0 || r.b.felt > 0) && (
        <p>
          单版感受　左版 {r.a.felt} 份中 {r.a.want} 份想继续、{r.a.stop} 份想早点结束。右版 {r.b.felt} 份中{' '}
          {r.b.want} 份想继续、{r.b.stop} 份想早点结束。
        </p>
      )}
      {!!r.drivers.length && (
        <details>
          <summary>
            影响选择的因素
            <ChevronDown />
          </summary>
          {r.drivers.map(x => (
            <p key={x.motive}>
              {x.label}　偏爱左版 {x.a}，右版 {x.b}，平票或未选 {x.tie + x.missing}。
            </p>
          ))}
        </details>
      )}
      <details>
        <summary>
          顺序与提前结束
          <ChevronDown />
        </summary>
        <p>
          左版先出场时，乐趣偏好为左 {r.orders[0].a}、右 {r.orders[0].b}。右版先出场时，为左 {r.orders[1].a}
          、右 {r.orders[1].b}。
        </p>
        <p>
          通过主线第一段　左 {r.a.rooms} / 右 {r.b.rooms}　·　完成整局　左 {r.a.wins} / 右 {r.b.wins}
        </p>
        {(r.a.exposure > 0 || r.b.exposure > 0) && (
          <p>
            通过首个星台　左 {r.a.passed} / 右 {r.b.passed}　·　使用撤回或重置　左 {r.a.retry} / 右{' '}
            {r.b.retry}　·　试了至少 8 步也没解开第一关　左 {r.a.struggle} / 右 {r.b.struggle}
          </p>
        )}
        {(r.a.flying > 0 || r.b.flying > 0) && (
          <p>
            通过首段风环　左 {r.a.sailed} / 右 {r.b.sailed}　·　使用引航　左 {r.a.assist} / 右 {r.b.assist}
            　·　反复尝试未过或请求引航　左 {r.a.stuck} / 右 {r.b.stuck}
          </p>
        )}
        <p>
          试玩时长中位数为左 {r.a.seconds} 秒、右 {r.b.seconds}{' '}
          秒。时间可能包含思考或卡关，不计作乐趣得分。只统计完成答卷的记录，未回传的离场无法观察。
        </p>
      </details>
      {r.n > 0 && (
        <details>
          <summary>
            分项偏好
            <ChevronDown />
          </summary>
          {r.details.map(x => (
            <VoteRow key={x.axis} title={axes[x.axis]} row={x} />
          ))}
        </details>
      )}
    </div>
  )
}
const fmt = (value: number, n: number) => value + ' / ' + n
function Machine({ pair, open }: { pair: TestPair; open: () => void }) {
  const { p } = useWorkshop()
  const [x, y] = [pair.a, pair.b].map(d => (d.wind ? flightStudy(d.wind) : undefined))
  const fly = (label: string, value: (m: NonNullable<typeof x>) => string) => (
    <div>
      <span>{label}</span>
      <b>{x ? value(x) : '—'}</b>
      <b>{y ? value(y) : '—'}</b>
    </div>
  )
  const cruises = [pair.a, pair.b].map(d => (d.voyage ? voyageStudy(d.voyage) : undefined))
  const ships = cruises.some(Boolean)
  const row = (label: string, test: (m: ReturnType<typeof voyageStudy>) => string) => (
    <div>
      <span>{label}</span>
      {cruises.map((s, i) => (
        <b key={i}>{s ? test(s) : '—'}</b>
      ))}
    </div>
  )
  const metrics = [pair.a, pair.b].map(trialSummary)
  const [left, right] = metrics
  const line = (label: string, measure: (m: NonNullable<typeof left>) => string) => (
    <div>
      <span>{label}</span>
      <b>{left ? measure(left) : '—'}</b>
      <b>{right ? measure(right) : '—'}</b>
    </div>
  )
  const info = (d: Design) =>
    p.versions.find(v => fingerprint(v.d) === fingerprint(d))?.results ||
    p.rounds.flatMap(r => r.candidates).find(x => fingerprint(x.d) === fingerprint(d))?.sample
  const values = [info(pair.a), info(pair.b)]
  const training = [practice(pair.a), practice(pair.b)]
  return (
    <div className="iv-evidence">
      <div className="iv-sub">
        <h2>
          <FlaskConical />
          机器试玩
        </h2>
        <span>结构检验</span>
      </div>
      <div className="iv-metrics">
        <div>
          <span>{ships ? '双船航行' : x || y ? '风环' : left || right ? '星台' : '已存的整局脚本'}</span>
          <b>左版</b>
          <b>右版</b>
        </div>
        {ships && (
          <>
            {row('可行开局合计', v => fmt(v.openings, 12))}
            {row('两种奖励都可取得', v => fmt(v.divisions, 3))}
            {row('使用变轨的航线', v => fmt(v.special, v.routes))}
            {row('偏航一步仍有解', v => fmt(v.recover, v.swerves) + ' · ' + v.rate + '%')}
          </>
        )}
        {ships && (x || y) && (
          <div>
            <span>风环</span>
            <b>左版</b>
            <b>右版</b>
          </div>
        )}
        {(x || y) && (
          <>
            {fly('原航线复验', m => fmt(m.times.length, 3))}
            {fly('去掉连招后失效', m => fmt(m.link, 3))}
            {fly('发力时机偏移仍通过', m => fmt(m.risk, m.tries))}
            {fly('起跳时机偏移仍通过', m => fmt(m.coast, m.tries))}
            {fly('观察位置再发力', m => fmt(m.adapt, m.tries))}
            {fly('连续起跳', m => fmt(m.hasty, m.tries))}
            {fly('随机按键通过', m => fmt(m.noise, m.tries))}
          </>
        )}
        {(x || y || ships) && (left || right) && (
          <div>
            <span>星台</span>
            <b>左版</b>
            <b>右版</b>
          </div>
        )}
        {left || right ? (
          <>
            {line('三关解法', m => m.shortest.map(x => x || '？').join(' / ') + ' 步')}
            {line('删除会改变解法的规则', m => fmt(m.ablated.filter(Boolean).length, m.ablated.length))}
            {line('换招有时间代价', m => fmt(m.multi, m.forks.length))}
            {line('多条同样快的选择', m => fmt(m.lower, m.forks.length))}
            {line('优先接近目标', m => fmt(m.goal, m.tries))}
            {line('优先靠近同伴', m => fmt(m.lantern, m.tries))}
            {line('随机行动通关', m => fmt(m.wander, m.tries))}
            {line('独立布局找到解', m => fmt(m.outside.solvable, m.outside.total))}
          </>
        ) : x || y || ships ? null : (
          <>
            <div>
              <span>脚本通关</span>
              {values.map((m, i) => (
                <b key={i}>{m ? fmt(m.clears, m.played) : '—'}</b>
              ))}
            </div>
            <div>
              <span>已验证组合</span>
              {values.map((m, i) => (
                <b key={i}>{m?.distinct ?? '—'}</b>
              ))}
            </div>
            <div>
              <span>单键通过</span>
              {values.map((m, i) => (
                <b key={i}>{m?.spam ?? '—'}</b>
              ))}
            </div>
          </>
        )}
      </div>
      {ships && (
        <p>
          逐条枚举三段航线。把每条解法的每一步换成其他三个按键，记录能直接续航到港的比例。撞礁、无效操作和需要撤回的情况都计为失败。
        </p>
      )}
      {(x || y) && (
        <p>
          同一套按键，分别将起跳和发力时机前后挪动 3、6、9 帧。另用三种看不到航线答案的策略各试 18
          次，每次最多 5 秒。
        </p>
      )}
      {left || right ? (
        <p>
          每关检查两个决策点。三种策略各试 18 次，都看不到答案。独立布局最多搜索 11 步，其中左版{' '}
          {left?.outside.limited ?? 0}、右版 {right?.outside.limited ?? 0} 次达到计算上限。
        </p>
      ) : x || y ? null : (
        <p>各版本的历史脚本样本量可能不同。操作证据用于发现问题，不推断玩家偏好。</p>
      )}
      {training.some(Boolean) && (
        <details className="iv-practice">
          <summary>
            学到的打法能带到下一关吗？
            <ChevronDown />
          </summary>
          <p>
            每次留一关作新题。在其余两关试六种打法，每种各试四遍，取过关次数最多的一种。换到没练过的关卡，和轮流用六种打法比较。双方遇到相同的新扰动，三关各测
            6 次。
          </p>
          {training.map(
            (t, i) =>
              t && (
                <div key={i}>
                  <b>
                    {i ? '右' : '左'}版　{t.before} → {t.after} / 18
                  </b>
                  <p>{t.text}</p>
                  {t.folds.map(row => (
                    <p key={row.held}>
                      留第 {row.held} 关　{row.champion}　{row.before} → {row.after} / 6
                    </p>
                  ))}
                </div>
              ),
          )}
          <p>这是机器从有限打法中挑选的结果。玩家能否自己发现、愿不愿意练习，要分开验证。</p>
        </details>
      )}
      <button className="iv-text" onClick={open}>
        查看实验室解法 <ArrowUpRight />
      </button>
    </div>
  )
}
function ModelPanel({ model, pair }: { model: Model; pair: TestPair }) {
  const prob = model.estimate(pair.a, pair.b)
  return (
    <details className="iv-learn">
      <summary>
        <span>项目偏好模型</span>
        <small>
          {model.active ? '已启用' : model.ready ? '留出验证未过' : '等待样本'}　{model.pairs} / {leastPairs}{' '}
          组
        </small>
        <ChevronDown />
      </summary>
      <p>
        当前有 {model.labels} 条可训练的明确乐趣偏好。每个对照至少三份，且覆盖两种顺序。积累至少 {leastPairs}{' '}
        组特征不同的对照、{leastLabels} 条记录后，在本地用成对逻辑回归学习哪些设计更受欢迎。
      </p>
      <p>
        同一对照的答卷一起留出。验证时预测误差用 Brier 分数衡量，固定猜一半是 0.25。只有低于 0.24
        才能影响下一批提案的试验顺序。
      </p>
      {model.error !== null && (
        <p>
          组外误差 {model.error.toFixed(3)}。
          {model.active && prob !== null
            ? '模型预测右版在明确偏好中约占 ' +
              pct(prob) +
              '。本项目中影响较大的特征有' +
              model.ranked
                .slice(0, 3)
                .map(v => v.name)
                .join('、') +
              '。这是待验证假设。'
            : '暂不改变排序。'}
        </p>
      )}
    </details>
  )
}

export function FunRoom() {
  const w = useWorkshop(),
    { p, go, update } = w
  const { toast } = useStudio()
  const choices = useMemo(() => testsOf(p), [p])
  const { l, r, linked, pair, bound } = useMemo(
    () => resolveTest(choices, w.index, w.inspection),
    [choices, w.index, w.inspection],
  )
  const [busy, lock] = useState(false)
  const [error, fail] = useState('')
  const [play, enter] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const model = useMemo(() => learn(verified(p), designs(p)), [p])
  if (!pair || !l || !r)
    return (
      <div className="iv-empty">
        <HeartPulse />
        <h2>需要两份可比较的设计</h2>
        <p>先生成不同玩法，或等制作人完成首轮进化。</p>
        <Btn onClick={() => go('lab')}>去玩法实验室</Btn>
      </div>
    )
  const report = judge(pairReviews(p, pair))
  const plan = planOf(p, pair)
  const sealed = !!plan && !plan.groups
  const partial = !!plan?.groups && !report.replication
  const hold = sealed || partial
  const facts = testFacts(pair)
  const poll = playerDirection(verified(p), p.d)
  const brief = hypothesis(pair, report)
  const history = p.protocols || []
  const lookup = (k: string) => choices.find(o => o.key === k)
  function isolate() {
    if (!pair || p.job || busy) return
    lock(true)
    fail('')
    try {
      const candidate = designControl(p, pair.a, [fingerprint(pair.b)])
      if (!candidate)
        throw Error('在现有约束下，暂时找不到另一条能通过原关卡、又只改一项的规则。可以换一个左版继续。')
      const newPair = { a: pair.a, b: candidate }
      if (update(x => recordControl(x, newPair))) {
        swap(fingerprint(newPair.a), fingerprint(newPair.b))
        toast('已保留主线。新实验只变动一项规则，等待盲测。')
        document.querySelector('.pf-fun .pf-scroll')?.scrollTo(0, 0)
      }
    } catch (e) {
      fail(message(e))
    } finally {
      lock(false)
    }
  }
  const baseName = filename(p.q.title) + '-' + fingerprint(pair.a) + '-' + fingerprint(pair.b)
  const swap = (a: string, b: string, pin = false) => {
    fail('')
    w.chooseTest({ left: a, right: b, fixed: pin }, true)
  }
  const pickers = [l, r].map((value, i) => (
    <label key={i}>
      <b>{i ? '右版' : '左版'}</b>
      <select
        value={value.key}
        aria-label={i ? '右版' : '左版'}
        onChange={e => {
          const next = e.target.value
          if (i) swap(next === l.key ? r.key : l.key, next)
          else swap(next, next === r.key ? l.key : r.key)
        }}
      >
        {choices.map(x => (
          <option key={x.key} value={x.key}>
            {x.title}
          </option>
        ))}
      </select>
    </label>
  ))
  const accept = (xs: unknown[]) => {
    if (update(x => acceptSurvey(x, pair, xs))) {
      enter(false)
      toast('已逐帧核验，重复输入自动跳过。')
      fail('')
    }
  }
  async function receive(files: File[]) {
    lock(true)
    try {
      if (files.length > 100 || files.some(f => !f.size || f.size > 92000))
        throw Error('每次最多 100 份答卷，每份不超过 92 KB。')
      const xs = await Promise.all(files.map(async f => JSON.parse(await f.text())))
      accept(xs)
    } catch (e) {
      fail(message(e))
    } finally {
      lock(false)
    }
  }
  async function share() {
    lock(true)
    fail('')
    try {
      await shareComparison(pair!, baseName)
    } catch (e) {
      fail(message(e))
    } finally {
      lock(false)
    }
  }
  function save() {
    const data = {
      format: 'playfold-fun-1',
      a: fingerprint(pair!.a),
      b: fingerprint(pair!.b),
      criterion: { minDirect, minOrder, minAgain },
      ...(plan
        ? {
            replicationPlan: {
              left: plan.left,
              right: plan.right,
              startedAt: plan.at,
              perGroup: plan.size,
              phase: sealed ? 'pending' : partial ? 'restore' : 'complete',
            },
          }
        : {}),
      result: report,
      comparison: facts,
      hypothesis: brief,
      transfer: [practice(pair!.a), practice(pair!.b)],
      mechanics: [pair!.a, pair!.b].map(d =>
        d.voyage ? voyageStudy(d.voyage) : d.wind ? flightStudy(d.wind) : trialSummary(d),
      ),
      note: '仅当前版本对。结果代表回传的答卷，不代表独立人数。机器数据不能证明乐趣。',
    }
    download(
      baseName + '-乐趣评审.json',
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    )
  }
  return (
    <div className="iv-page iv-fun">
      <div className="iv-title">
        <div>
          <h1>乐趣评审</h1>
        </div>
        <div className="iv-actions">
          <Btn onClick={save} icon={<Download />}>
            评审报告
          </Btn>
          <Btn kind="primary" disabled={busy || !!p.job || hold} onClick={() => enter(true)} icon={<Play />}>
            本机盲测
          </Btn>
        </div>
      </div>
      <div className="iv-pair">
        {pickers[0]}
        <button aria-label="交换对照顺序" onClick={() => swap(r.key, l.key)}>
          <Repeat2 />
        </button>
        {pickers[1]}
      </div>
      <div className="iv-scope">
        <span>
          {facts.voyage
            ? facts.isolated
              ? '三段航图、操舵方式和主线相同，只改变 K 键的变轨技能。'
              : facts.common
                ? '航图一致，同时比较操舵规则或主线差异。'
                : '航图与规则共同变化，本次结果用于比较整套方案。'
            : facts.air && facts.isolated
              ? '同一组风环、判定范围与主线，仅动作规则不同。'
              : facts.air && facts.common
                ? '风环一致，同时比较动作与主线差异。'
                : facts.isolated
                  ? '地图、目标、步数与主线相同，仅对比规则。'
                  : facts.common
                    ? '星台地图和步数一致，同时比较目标或主线差异。'
                    : facts.variance !== undefined
                      ? '关卡和规则同时变化，结果只能归因于整套方案。'
                      : '本次比较 ' + facts.diff.map(x => x.label).join('、') + '。'}
        </span>
        {linked && (
          <button className="iv-text" aria-pressed={bound} onClick={() => swap(l.key, r.key, !bound)}>
            {bound ? <Check /> : null}
            {bound ? '已固定左版地图' : '固定左版地图复验'}
          </button>
        )}
      </div>
      {brief && (
        <div className="iv-hypothesis">
          <div>
            <b>{brief.factor ? '单项对照' : '设计师假设'}</b>
            <span>{brief.change || brief.signal}</span>
          </div>
          <p>
            {brief.factor ? brief.signal + ' ' : ''}
            {brief.evidence} {brief.question}
          </p>
          <div>
            <small>{brief.watch}</small>
            <button
              className="iv-text"
              disabled={busy || !!p.job}
              onClick={isolate}
              title="以左版为基准，固定布局和主线，重新验证一个动作或条件"
            >
              <FlaskConical />
              {brief.factor ? '换一项实验' : '以左版生成单项对照'}
            </button>
          </div>
        </div>
      )}
      <div className="iv-verdict" data-call={report.call}>
        <div>
          <HeartPulse />
          <div>
            <h2>
              {sealed ? '已约定两批各 ' + plan.size + ' 份' : partial ? '等待两批原始答卷' : synopsis(report)}
            </h2>
            <p>
              {sealed
                ? '请导出同一份双版盲测，在分批复验中收齐两组后一起核验。已有票数暂时不参与评审。'
                : partial
                  ? '重放原始答卷后再揭晓结论。'
                  : report.reasons[0] ||
                    '两个顺序的乐趣偏好一致，再玩意愿与实际加玩也支持同一版。仅适用于本轮回传的答卷。'}
            </p>
            {!hold && report.reasons.length > 1 && <p>{report.reasons.slice(1).join(' ')}</p>}
            {!!report.unseen && (
              <p>
                核验了 {report.returned} 份答卷，其中 {report.unseen}{' '}
                份没有在两侧的回放中都触发差异，单独记录，不计偏好票，不参与学习。
              </p>
            )}
            {!!report.unnoticed && (
              <p>
                另有 {report.unnoticed} 份答卷表示没有感觉到区别。保留在覆盖率中，不计偏好票，也不参与学习。
              </p>
            )}
            {p.job && <p>制作完成或暂停后可导入答卷、开始本机盲测。</p>}
            {!!p.unverified?.length && (
              <p>本项目有 {p.unverified.length} 条仅有摘要的导入记录。请重新导入原始答卷复核。</p>
            )}
          </div>
        </div>
        <div className="iv-actions">
          <Btn kind="tint" icon={<Download />} onClick={share} disabled={busy}>
            导出双版盲测
          </Btn>
          {!sealed && (
            <Btn icon={<FileInput />} disabled={busy || !!p.job} onClick={() => input.current?.click()}>
              导入答卷
            </Btn>
          )}
          <input
            type="file"
            multiple
            hidden
            ref={input}
            accept=".json"
            aria-label="选择盲测答卷"
            onChange={e => {
              const files = Array.from(e.currentTarget.files || [])
              e.target.value = ''
              if (files.length) void receive(files)
            }}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="iv-error">
          {error}
        </p>
      )}
      <ReplicationPanel
        key={baseName + '-' + (plan?.at || 0) + '-' + Number(!!plan?.groups)}
        pair={pair}
        result={report}
        busy={busy}
        refocus={() => swap(fingerprint(pair.a), fingerprint(pair.b))}
      />
      <div className="iv-evidence-grid">
        <Human r={report} />
        <Machine pair={pair} open={() => go('lab')} />
      </div>
      <div className="iv-next">
        <div>
          <h2>下一次实验</h2>
          <p>
            {hold
              ? '收齐并核验两批答卷再判断。两批的意见分歧会保留在评审报告里。'
              : poll.weak
                ? '现有主线的' + axes[poll.weak] + '有较多反向票，建议单独改这一项并复测。'
                : report.n && report.call === 'mixed'
                  ? '保留对照，先检查操作摩擦和顺序差异，再换一组独立试玩者复测。'
                  : report.call === 'b' || report.call === 'a'
                    ? '把领先方案交给 RSI 检查整局通路和副作用。玩家偏好不会跳过玩法验证。'
                    : '将同一份离线文件交给多位试玩者。系统随机安排顺序，先锁定感受，再提供可跳过的加玩。'}
          </p>
        </div>
        {!hold && (report.call === 'a' || report.call === 'b') ? (
          <Btn
            kind="tint"
            onClick={() => {
              const d = pair[report.call as 'a' | 'b']
              if (fingerprint(d) === fingerprint(p.d)) go('rsi')
              else w.stage(d, true)
            }}
            disabled={!!p.job || !complete(p) || !!pending(p)}
          >
            交给 RSI 复验
          </Btn>
        ) : (
          <button className="iv-text" onClick={() => go('lab')}>
            改写规则 <ArrowUpRight />
          </button>
        )}
      </div>
      {!!p.replications?.length && (
        <details className="iv-learn">
          <summary>
            分批复验计划　{p.replications.length}
            <ChevronDown />
          </summary>
          <div className="iv-protocols">
            {p.replications.map(m => (
              <button
                key={m.left + '-' + m.right}
                className="iv-text"
                onClick={() => {
                  swap(m.left, m.right)
                  document.querySelector('.pf-fun .pf-scroll')?.scrollTo(0, 0)
                }}
              >
                {lookup(m.left)?.title} → {lookup(m.right)?.title}　{m.size} × 2 ·{' '}
                {!m.groups
                  ? '待收卷'
                  : m.groups.flat().some(id => p.unverified?.includes(id))
                    ? '待复核'
                    : '已收齐'}
                <ArrowUpRight />
              </button>
            ))}
          </div>
        </details>
      )}
      {!!history.length && (
        <details className="iv-learn">
          <summary>
            已保存的单项实验　{history.length}
            <ChevronDown />
          </summary>
          <div className="iv-protocols">
            {history.map((x, i) => (
              <button
                key={i}
                className="iv-text"
                onClick={() => {
                  swap(x.left, x.right)
                  document.querySelector('.pf-fun .pf-scroll')?.scrollTo(0, 0)
                }}
              >
                {lookup(x.left)?.title} → {lookup(x.right)?.title}
                <ArrowUpRight />
              </button>
            ))}
          </div>
        </details>
      )}
      <ModelPanel model={model} pair={pair} />
      <details className="iv-learn">
        <summary>
          AI 何时判断有一版更好玩？
          <ChevronDown />
        </summary>
        <p>
          本轮采用内部试验门槛。至少 {minDirect} 份明确乐趣偏好，两种顺序各 {minOrder} 份以上，至少 {minAgain}{' '}
          份明确再玩意愿和 {minAgain}{' '}
          次可重放的自愿加玩。明确偏好须超过去重回传答卷的一半，加玩至少覆盖三分之一。加玩需要不同场景种子和可复放的有效操作。
        </p>
        <p>
          乐趣和加玩的 95% Wilson 区间都要排除
          50%，交换试玩顺序后偏好方向一致，且过半加玩者同时偏爱并选择了领先版。若再玩意愿方向相反，或赢得偏好的一版有更多明显卡关和早退，保持待复验。三项来自同一份答卷，不能当作三次独立验证。
        </p>
        <p>
          每份操作也会交给另一版执行。没有在两侧都触发可观察差异的记录不计入偏好票，但保留在覆盖率的分母中。在回放触发差异的记录中，若至少三分之一表示没感觉到区别，也暂不选版。单版感受达到
          8
          份后，领先版若至少三分之一想提前结束，同样需要复验。这里只检验位置、任务、反馈等可复现状态，无法确认注意力或音频感受。
        </p>
        <p>
          答卷可核验输入，无法证明身份或排除全部脚本。这里的样本是去重后的记录，区间仅作探索参考。旧版没有采集的项目算缺失。
          {isReturnTrial(pair) ? '这次比较跨局来信，前两轮需到达指定终幕。' : ''}
        </p>
      </details>
      {play && <Interactive pair={pair} close={() => enter(false)} save={s => accept([s])} />}
    </div>
  )
}
