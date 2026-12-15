import { useState } from 'react'
import { ArrowRight, Check, Download, RotateCcw } from 'lucide-react'
import { axisList, axes } from './design.ts'
import {
  type Again,
  type Impression,
  type Motive,
  impressions,
  motives,
  type TestPair,
  type Run,
  type Sheet,
  type PickSide,
  type Summary,
  type Ratings,
  isReturnTrial,
  testStart,
  questions,
  availableRating,
} from './survey.ts'
import { blindBoard } from './duel.ts'
import { Player, seconds } from './Player.tsx'
import { graphic } from './art.ts'
import './survey.css'
const options: [PickSide, string][] = [
  ['a', 'A 版'],
  ['b', 'B 版'],
  ['tie', '差不多'],
]
function Selection({
  text,
  pick,
  value,
  skip = false,
}: {
  text: string
  pick: (v?: PickSide) => void
  value?: PickSide
  skip?: boolean
}) {
  return (
    <div role="group" aria-label={text} className="td-rating">
      {options.map(([k, label]) => (
        <button key={k} aria-pressed={value === k} onClick={() => pick(k)}>
          {label}
        </button>
      ))}
      {skip && (
        <button aria-pressed={!value} onClick={() => pick()}>
          跳过
        </button>
      )}
    </div>
  )
}
type Completed = { run: Run; s: Summary }
export function SurveyPlayer({ pair, submit }: { pair: TestPair; submit?: (sheet: Sheet) => void }) {
  const [reverse] = useState(() => !!(crypto.getRandomValues(new Uint8Array(1))[0] & 1))
  const [items, set] = useState<Completed[]>([])
  const [playing, play] = useState(false)
  const [choice, select] = useState<PickSide>()
  const [ratings, rate] = useState<Ratings>({})
  const [feel, record] = useState<[Impression | null, Impression | null]>([null, null])
  const [motive, why] = useState<Motive>()
  const [enjoy, setEnjoy] = useState<PickSide>()
  const [locked, commit] = useState(false)
  const [side, choose] = useState<'a' | 'b'>()
  const [bonus, keep] = useState<Again>()
  const [saved, mark] = useState(false)
  const versions = reverse ? [pair.b, pair.a] : [pair.a, pair.b]
  const i = items.length
  const index = side ? Number(side === 'b') : i
  const name = index ? 'B 版' : 'A 版'
  function run(r: Run, s: Summary) {
    if (side) {
      keep({ side, run: r })
      choose(undefined)
    } else set(previous => [...previous, { run: r, s }])
    play(false)
    window.scrollTo(0, 0)
  }
  function save() {
    if (!choice || i !== 2) return
    const data: Sheet = {
      format: 'playfold-tide-pair-1',
      runs: [items[0].run, items[1].run],
      ratings,
      choice,
      ...(enjoy ? { enjoy } : {}),
      ...(motive ? { motive } : {}),
      ...(feel.some(Boolean) ? { impressions: feel } : {}),
      again: bonus || { side: 'skip' },
    }
    if (!bonus) keep({ side: 'skip' })
    if (submit) {
      submit(data)
      return
    }
    const a = document.createElement('a')
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
    a.href = url
    a.download = '双版试玩答卷.json'
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
    mark(true)
  }
  const previous = () => {
    set(items.slice(0, -1))
    select(undefined)
    setEnjoy(undefined)
    why(undefined)
    record([i === 2 ? feel[0] : null, null])
    rate({})
    mark(false)
  }
  const again = isReturnTrial(pair)
  const board = !again && blindBoard(pair.a.voyage, pair.b.voyage)
  if (playing)
    return (
      <Player
        start={{
          title: name,
          d: versions[index],
          independent: versions.some(d => !!d.voyage?.weave),
          ...testStart(versions[index], again, !!side, versions[1 - index]),
        }}
        onBack={() => {
          play(false)
          choose(undefined)
        }}
        extra={!!side}
        blind={run}
      />
    )
  return (
    <main className="td-survey">
      <div className="td-survey-cover">
        <img src={graphic('bellnight')} alt="" />
        <div>
          <span>Playfold　 /　 双版盲测</span>
          <h1>
            {locked
              ? bonus
                ? '感谢试玩'
                : '要再玩一会儿吗？'
              : i === 2
                ? '这两版玩起来如何？'
                : i === 1
                  ? '接着试试 B 版'
                  : '在云海里走两遍'}
          </h1>
        </div>
      </div>
      <div className="td-survey-form">
        {!locked && (
          <div className="td-steps">
            {['试玩 A 版', '试玩 B 版', '留下感受'].map((k, n) => (
              <b key={k} aria-current={n === i ? 'step' : undefined}>
                {i > n ? <Check /> : n + 1}　{k}
              </b>
            ))}
          </div>
        )}
        {i > 0 && !locked && (
          <section className="td-emotion">
            <h2>刚才玩 {i === 1 ? 'A' : 'B'} 版时，你的感受更接近哪种？</h2>
            <div className="td-rating" role="group" aria-label="单版感受">
              {(Object.keys(impressions) as Impression[]).map(k => (
                <button
                  key={k}
                  aria-pressed={feel[i - 1] === k}
                  onClick={() => record(i === 1 ? [k, null] : [feel[0], k])}
                >
                  {impressions[k]}
                </button>
              ))}
              <button
                aria-pressed={!feel[i - 1]}
                onClick={() => record(i === 1 ? [null, null] : [feel[0], null])}
              >
                跳过
              </button>
            </div>
          </section>
        )}
        {i < 2 && (
          <>
            {board ? (
              <p>两版顺序随机，从同一张海图开始。自行选择航线，体验抵达后的挑战。两版均可提前结束。</p>
            ) : again ? (
              <p>
                两版顺序随机，都从星落港通关后的同一条件开始再战。请先下桥救阿璃，再选回音栈道，进入鲸眠之门后即可交卷。其余选择由你决定。
              </p>
            ) : (
              <p>
                两版顺序随机，起点与场景种子一致。请像平时玩游戏一样作选择。通过第二段再比较，会更容易发现差别。
              </p>
            )}
            <p>
              {versions[i].voyage
                ? '方向键操舵，J 直行，K 变轨，L 撤回。可用的其他操作会在海图上提示。'
                : versions[i].wind
                  ? '风环用方向键跑动，空格起跳，蓄风后在空中再按空格发力。J 看航线，L 重置。请至少发力一次。'
                  : versions[i].sigil
                    ? '星台用方向键移动，J 和 K 施展星术，L 撤回，空格重置。请至少走四步并试两项星术。'
                    : '方向键移动，空格跳跃，J 互动，L 开护幕。'}
              触屏可用屏幕按键。按 P 或点暂停，
              {again ? '到达指定关卡后即可交卷。' : '可在手动操作至少 5 秒后提前交卷。'}
            </p>
          </>
        )}
        {i === 2 && !locked && (
          <>
            <div className="td-test-rows">
              {items.map(({ s }, i) => (
                <div key={i}>
                  <b>{i ? 'B' : 'A'} 版</b>
                  <span>
                    {seconds(s.frames)} · {s.won ? '已通关' : s.rooms + ' 段完成'} · {s.decisions} 次选择
                  </span>
                </div>
              ))}
            </div>
            <section>
              <h2>刚才哪一版玩起来更有趣？</h2>
              <Selection text="实际乐趣" value={enjoy} pick={setEnjoy} skip />
            </section>
            <section>
              <h2>如果再玩一局，你选哪版？</h2>
              <Selection
                text="再玩偏好"
                value={choice}
                pick={k => {
                  select(k)
                  mark(false)
                }}
              />
            </section>
            <section>
              <h2>哪一点最影响刚才的选择？</h2>
              <div className="td-rating td-why" role="group" aria-label="影响选择的因素">
                {(Object.keys(motives) as Motive[]).map(k => (
                  <button key={k} aria-pressed={motive === k} onClick={() => why(k)}>
                    {motives[k]}
                  </button>
                ))}
                <button aria-pressed={!motive} onClick={() => why(undefined)}>
                  跳过
                </button>
              </div>
            </section>
            {axisList.map(k => (
              <section key={k}>
                <h2>{questions[k]}</h2>
                {availableRating(items[0].s, items[1].s, k) ? (
                  <Selection
                    text={axes[k]}
                    skip
                    value={ratings[k]}
                    pick={n => {
                      rate({ ...ratings, [k]: n })
                      mark(false)
                    }}
                  />
                ) : (
                  <small>两版尚未体验到足够的相关内容，本题跳过。</small>
                )}
              </section>
            ))}
          </>
        )}
        {locked && !bonus && (
          <>
            <p>评价已锁定。可以直接结束，也可以任选一版再玩。加玩没有奖励，选择完全自愿。</p>
            <div className="td-optional">
              {(['a', 'b'] as const).map(k => (
                <button
                  key={k}
                  onClick={() => {
                    choose(k)
                    play(true)
                  }}
                >
                  再玩 {k.toUpperCase()} 版
                </button>
              ))}
            </div>
          </>
        )}
        {bonus?.side && bonus.side !== 'skip' && (
          <p>
            已记录加玩 {bonus.side.toUpperCase()} 版。
            {submit ? '点下方按钮将结果记入创作台。' : '请下载答卷。'}
          </p>
        )}
        <small>
          {submit
            ? '只在本项目中保存选择和试玩摘要，原始按键用于核验，随后丢弃。'
            : '全程离线。答卷包含试玩与自愿加玩的操作、校验值和选择。你可以检查文件再自行交给创作者。页面不会自动发送。'}
        </small>
        <footer>
          {i > 0 && !locked && (
            <button onClick={previous}>
              <RotateCcw />
              重试上一版
            </button>
          )}
          {i < 2 ? (
            <button className="td-call" onClick={() => play(true)}>
              开始 {name}
              <ArrowRight />
            </button>
          ) : !locked ? (
            <button
              className="td-call"
              disabled={!choice}
              onClick={() => {
                commit(true)
                window.scrollTo(0, 0)
              }}
            >
              确认选择 <ArrowRight />
            </button>
          ) : (
            <button className={bonus ? 'td-call' : ''} disabled={!choice} onClick={save}>
              {submit ? <Check /> : <Download />}
              {submit
                ? bonus
                  ? '保存本地结果'
                  : '不加玩，保存结果'
                : saved
                  ? '重新下载答卷'
                  : bonus
                    ? '下载答卷'
                    : '不加玩，下载答卷'}
            </button>
          )}
        </footer>
        {saved && <p role="status">下载已发起。把 JSON 文件交给创作者即可。</p>}
      </div>
    </main>
  )
}
