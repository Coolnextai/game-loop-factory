import { useEffect, useRef, useState } from 'react'
import { Check, Play, ChevronRight, Feather, Download, ArrowLeft } from 'lucide-react'
import { Player } from './Player.tsx'
import { asset, sky } from './art.ts'
import {
  tasks,
  reasons,
  checkPair,
  buildAnswer,
  pairSeed,
  type Pair,
  type Leg,
  type Answer,
  type Reason,
  type Ballot,
} from './pair.ts'
import './pair.css'

function download(answer: Answer) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(answer)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = '渡铃-盲测答卷-' + crypto.randomUUID().slice(0, 8) + '.json'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export function PairRun({
  pair,
  cancel,
  submit,
}: {
  pair: Pair
  cancel?: () => void
  submit?: (a: Answer) => void
}) {
  checkPair(pair)
  const [back] = useState(() => !!(crypto.getRandomValues(new Uint8Array(1))[0] & 1))
  const [runs, keep] = useState<Leg[]>([]),
    [playing, start] = useState(false)
  const [choice, prefer] = useState<Ballot>(),
    [why, explain] = useState<Reason>(),
    [info, say] = useState('')
  const [sent, done] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const task = tasks[pair.scope],
    index = runs.length
  const spec = (back ? [pair.other, pair.base] : [pair.base, pair.other])[index]
  useEffect(() => {
    if (!playing) host.current?.focus({ preventScroll: true })
  }, [playing])
  function save() {
    if (choice === undefined || !why || index !== 2) return
    const answer = buildAnswer(pair, back, runs as [Leg, Leg], choice, why)
    if (submit) submit(answer)
    else {
      download(answer)
      done(true)
    }
  }
  function finish(leg?: Leg) {
    start(false)
    if (!leg)
      say(
        '刚才没有留下足够的操作。' +
          (pair.scope === 'intro' ? '到达第二段后再结束。' : '请至少玩 3 秒，并尝试留影和收弦。'),
      )
    else {
      keep(prev => [...prev, leg])
      say('')
    }
  }
  if (playing && spec)
    return (
      <Player
        spec={spec}
        title={'盲测 · 第 ' + (index + 1) + ' 轮'}
        stage={task.stage}
        seed={pairSeed}
        practice
        onBack={() => finish()}
        study={{ scope: pair.scope, done: finish }}
      />
    )
  return (
    <div ref={host} className="be-pair" role={cancel ? 'dialog' : 'main'} aria-label="双版盲测" tabIndex={-1}>
      <section>
        <div
          className="be-pair-image"
          style={{
            backgroundImage: 'url("' + asset(sky(task.stage > 2 ? 'lunar' : pair.base.landscape)) + '")',
          }}
        />
        <div className="be-pair-copy">
          <header>
            <Feather />
            渡铃 · {task.name}
            <i />
            双版盲测
          </header>
          {index < 2 ? (
            <>
              <h2>{index === 0 ? '哪一版让你想再玩一次？' : '再试一次，同一段旅途。'}</h2>
              <p>
                {task.goal}两轮顺序随机，每轮最多 90 秒。
                {pair.scope === 'intro' ? '到达第二段后' : '尝试过留影和收弦后'}，可在暂停菜单结束本轮。
              </p>
              <div className="be-pair-help">
                <span>
                  <b>J</b>留影
                </span>
                <span>
                  <b>移动或跳跃</b>拉弦穿铃
                </span>
                <span>
                  <b>J 或 K</b>收弦
                </span>
                <span>
                  <b>L</b>静潮
                </span>
              </div>
              <p>
                金铃拨弦，蓝铃回身，白铃任选。看画面下方的提示。
                {task.stage > 2 ? '带有风羽，可以二段跳。' : ''}
              </p>
              <p className="be-pair-tip">
                {submit
                  ? '确认后在本机校验两次操作，只保存选择和结果摘要。'
                  : '答卷包含两轮的游戏按键、结果校验值和选择，不含姓名。文件保存在本机，由你决定是否交给创作者。'}
                不自动上传。
              </p>
              {info && <p className="be-pair-warn">{info}</p>}
              <div className="be-pair-actions">
                <button className="be-pair-go" onClick={() => start(true)}>
                  <Play />
                  开始第{index ? '二' : '一'}轮
                </button>
                {cancel && (
                  <button onClick={cancel}>
                    <ArrowLeft />
                    退出盲测
                  </button>
                )}
              </div>
            </>
          ) : sent ? (
            <>
              <h2>谢谢你完成两轮试玩。</h2>
              <p>答卷已生成。可以把下载的 JSON 文件交给创作者。刷新后将开始一组新试玩。</p>
              <div className="be-pair-actions">
                <button onClick={save}>
                  <Download />
                  重新下载同一份答卷
                </button>
              </div>
            </>
          ) : (
            <>
              <h2>你更想重玩哪一轮？</h2>
              <div className="be-pair-grid">
                {(['第一轮', '第二轮', '都一样'] as const).map((v, i) => (
                  <button key={i} onClick={() => prefer(i as Ballot)} aria-pressed={choice === i}>
                    {v}
                    {choice === i && <Check />}
                  </button>
                ))}
              </div>
              <p>最影响你选择的是什么？</p>
              <div className="be-pair-grid">
                {(Object.keys(reasons) as Reason[]).map(v => (
                  <button key={v} onClick={() => explain(v)} aria-pressed={why === v}>
                    {reasons[v]}
                    {why === v && <Check />}
                  </button>
                ))}
              </div>
              <div className="be-pair-actions">
                <button className="be-pair-go" onClick={save} disabled={choice === undefined || !why}>
                  {submit ? '确认并存到本机' : '下载答卷 JSON'}
                  <ChevronRight />
                </button>
                {cancel && <button onClick={cancel}>不保存，退出</button>}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  )
}
