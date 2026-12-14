import { useState, useRef, useEffect } from 'react'
import {
  ArrowRight,
  Check,
  Gamepad2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
  Maximize,
  Smile,
  CloudRain,
  HelpCircle,
} from 'lucide-react'
import { useStudio } from '../studio.tsx'
import { goal, labels } from '../core/spec.ts'
import type { Subjects } from '../core/study.ts'
import type { Library } from '../runtime/art.ts'
import { type Vote, lookup, uid, tags, type ExperienceMark } from '../core/project.ts'
import { pairing } from '../core/feedback.ts'
import { type Runner, emptySnap } from '../runtime/runner.ts'
import { Stage } from '../runtime/Stage.tsx'
import { Btn, IconBtn, Logo, Note } from './ui.tsx'
import { describe, clock } from '../core/replay.ts'
import { progress } from '../core/play.ts'
type Step = 'intro' | 'first' | 'second' | 'vote' | 'thanks'
export function BlindTest({ ids, close }: { ids: [string, string]; close: () => void }) {
  const ui = useStudio(),
    { w, p, patch } = ui
  const [pair] = useState(() => pairing(p.votes, ids[0], ids[1]))
  return (
    <Trial
      pair={pair}
      versions={[lookup(p, ids[0])!, lookup(p, ids[1])!]}
      images={w.library}
      submit={vote => patch(p => ({ ...p, votes: [vote, ...p.votes] }))}
      close={close}
    />
  )
}

export function Trial({
  pair,
  versions,
  images,
  submit,
  close,
  portable = false,
}: {
  pair: [string, string]
  versions: Subjects
  images: Library
  submit: (v: Vote) => void
  close: () => void
  portable?: boolean
}) {
  const [step, show] = useState<Step>('intro')
  const [sent, record] = useState<Vote>()
  const [sound, setSound] = useState(false),
    [full, expand] = useState(false)
  const [stats, results] = useState<Vote['stats']>([])
  const [marks, mark] = useState<ExperienceMark[]>([])
  const [choice, select] = useState(''),
    [comment, input] = useState(''),
    [leaving, confirm] = useState(false)
  const runner = useRef<Runner | null>(null)
  const [snap, sync] = useState(emptySnap)
  const submitted = useRef(false),
    [best, remember] = useState<Vote['stats'][0]>()
  const r = versions.find(x => x.id === pair[step === 'second' ? 1 : 0])!,
    s = r.spec,
    k = s.kind
  const live = snap.phase === 'live',
    isPlay = step === 'first' || step === 'second'
  const name = step === 'first' ? 'A' : 'B'
  useEffect(() => {
    const old = document.title
    document.title = '试玩 · Playfold'
    return () => {
      document.title = old
    }
  }, [])
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [step])
  function stat() {
    const g = runner.current?.game
    const current = g ? { frame: g.state.t, progress: progress(g), status: g.state.status } : undefined
    return best && (!current || best.progress >= current.progress) ? best : current
  }
  function atMoment(beat: keyof typeof tags) {
    const cur = runner.current
    if (!cur?.game.state.t) return
    const z = cur.game.state
    const where =
      k === 'space'
        ? Math.min(r.spec.length, z.stage + 1)
        : k === 'jump'
          ? z.high + 1
          : k === 'grow'
            ? z.day
            : z.stage + 1
    const record: ExperienceMark = {
      revision: r.id,
      beat,
      frame: z.t,
      position: describe(cur.game),
      trace: { seed: cur.seed, inputs: cur.all.slice(0, z.t) },
      point: where,
    }
    mark(prev => [...prev.filter(m => m.revision !== r.id || m.beat !== beat), record])
    cur.c.canvas.focus({ preventScroll: true })
  }
  function save(exit = false) {
    if (submitted.current) return
    const partial = stat()
    const vote: Vote = {
      id: uid(),
      at: Date.now(),
      pick: exit ? 'exit' : choice,
      moments: exit ? [] : marks,
      pair,
      comment: exit ? '' : comment.trim(),
      stats: exit && partial ? [...stats, partial] : stats,
    }
    if (!portable) submit(vote)
    record(vote)
    confirm(false)
    submitted.current = true
    if (exit && !portable) {
      close()
      return
    }
    show('thanks')
  }
  function leave() {
    if (step === 'intro' || step === 'thanks') close()
    else {
      runner.current?.pause()
      confirm(true)
    }
  }
  const valid = !!best || snap.status !== 'playing' || (k === 'grow' ? snap.day >= 3 : snap.frame >= 180)
  function next() {
    const g = stat()
    if (!valid || !g) return
    results([...stats, g])
    remember(undefined)
    sync(emptySnap())
    show(step === 'first' ? 'second' : 'vote')
  }
  function restart() {
    const g = stat()
    if (valid && g) remember(g)
    runner.current?.reset()
  }
  const hide = () => expand(false)
  const mute = () => setSound(!sound)
  return (
    <div className="trial-shell">
      <header>
        <Logo />
        <span>{portable ? '离线盲测' : '同机试玩'}</span>
        {(!portable || (step !== 'intro' && step !== 'thanks')) && (
          <IconBtn label="离开试玩" onClick={leave}>
            <X />
          </IconBtn>
        )}
      </header>
      {step === 'intro' ? (
        <section className="trial-intro">
          <div className="trial-emblem">
            <Gamepad2 />
          </div>
          <h1>哪一版更想再玩一次？</h1>
          <p>
            {portable
              ? '接下来会依次体验两个匿名版本，首次随机排序。'
              : '请把设备交给试玩者。接下来会依次体验两个匿名版本，顺序会在不同场次中平衡。'}
            可以选其中一版，也可以两版都不选。
          </p>
          <div className="trial-details">
            <b>{labels[k]} · 操作提示</b>
            <p>
              {k === 'space'
                ? versions.some(v => v.spec.mission)
                  ? '地面用 WASD 移动、空格跳跃。飞行时 A / D 转向、W / S 升降、E 减速。请按每版的任务目标行动。'
                  : 'WASD 或方向键移动，空格跳过断口。按 E 接通中继站并启动星门。可以试试 Shift 推进、Q 扫描和 F 维修。'
                : k === 'grow'
                  ? '每天做一次选择，在限期内攒够目标金币。点击下方选项，或用数字键 1–4。'
                  : k === 'rally'
                    ? '自动前进。左右键转向，按下键减速，空格加速。沿赛道开到终点，可尝试走绿色近路。'
                    : '左右方向键移动，空格起跳。尝试在空中再次按下或长按跳跃，看看会发生什么。也可以试试 X 键。'}
            </p>
          </div>
          <Note>
            {portable
              ? '全程离线。选择后可下载反馈文件，是否交给创作者由你决定。文件包含进度、选择及选填理由。'
              : '开始即同意保存在此设备上的匿名场次记录，包括进度、选择及选填理由。'}
            主动标记感受时会保存截至该刻的游戏操作，供回放分析。中途退出不保留标记。请勿填写个人信息。
          </Note>
          <div className="trial-btns">
            {!portable && <Btn onClick={close}>暂不参加</Btn>}
            <Btn kind="primary" onClick={() => show('first')}>
              开始试玩 <ArrowRight />
            </Btn>
          </div>
        </section>
      ) : isPlay ? (
        <main className="trial-game">
          <div className="trial-head">
            <div>
              <h2>版本 {name}</h2>
              <span>{step === 'first' ? '1' : '2'} / 2</span>
            </div>
            <div>
              <IconBtn label="重新开始" onClick={restart}>
                <RotateCcw />
              </IconBtn>
              <IconBtn label={sound ? '静音' : '声音'} onClick={mute}>
                {sound ? <Volume2 /> : <VolumeX />}
              </IconBtn>
              <IconBtn label="全屏" onClick={() => expand(true)}>
                <Maximize />
              </IconBtn>
              {k !== 'grow' && (
                <Btn
                  kind="tint"
                  icon={live ? <Pause /> : <Play />}
                  onClick={() => (live ? runner.current?.pause() : runner.current?.start())}
                >
                  {live ? '暂停' : '开始'}
                </Btn>
              )}
            </div>
          </div>
          <Stage
            key={name}
            s={s}
            images={images}
            runner={runner}
            off={leaving}
            sound={sound}
            onChange={sync}
            full={full}
            leaveFull={hide}
            toggleSound={mute}
            done={g => remember({ frame: g.state.t, progress: progress(g), status: g.state.status })}
          />
          <div className="feeling-strip">
            <span>
              标记这一刻 <small>选填</small>
            </span>
            {(['spark', 'stuck', 'puzzle'] as const).map((id, i) => {
              const Icon = [Smile, CloudRain, HelpCircle][i],
                existing = marks.find(m => m.revision === r.id && m.beat === id)
              return (
                <button
                  key={id}
                  disabled={!snap.frame}
                  title={existing ? '点击更新到当前时刻' : '保存这一刻的游戏操作'}
                  aria-pressed={!!existing}
                  onClick={() => atMoment(id)}
                >
                  <Icon />
                  {tags[id]}
                  {existing && <small>{clock(s, existing.frame)}</small>}
                </button>
              )
            })}
          </div>
          <div className="trial-next">
            <div>
              <b>{goal(s)}</b>
              <p>
                {valid
                  ? '体验充分后可以继续。'
                  : k === 'grow'
                    ? '先完成至少两次行动。'
                    : '先试玩至少 3 秒，随时可以重新开始。'}
              </p>
            </div>
            <Btn kind="primary" onClick={next} disabled={!valid}>
              {step === 'first' ? '体验版本 B' : '给出选择'}
              <ArrowRight />
            </Btn>
          </div>
        </main>
      ) : step === 'vote' ? (
        <section className="trial-intro votes">
          <h1>如果再玩一局，你选哪一版？</h1>
          <p>跟着第一感觉选择。你的回答将帮助创作者调整游戏。</p>
          <div className="preference-options">
            {[
              [pair[0], '版本 A'],
              [pair[1], '版本 B'],
              ['none', '两版都不玩'],
            ].map(([x, label]) => (
              <button key={x} aria-pressed={choice === x} onClick={() => select(x)}>
                {label}
                {choice === x && <Check size={16} />}
              </button>
            ))}
          </div>
          {!!marks.length && (
            <div className="review-marks">
              <b>保留这些标记？</b>
              {marks.map((m, i) => (
                <div key={i}>
                  <span>
                    {m.revision === pair[0] ? 'A' : 'B'} · {clock(s, m.frame)} · {tags[m.beat]}
                  </span>
                  <IconBtn label={'移除标记 ' + (i + 1)} onClick={() => mark(ms => ms.filter(x => m !== x))}>
                    <X />
                  </IconBtn>
                </div>
              ))}
            </div>
          )}
          <label className="control">
            为什么这样选？（选填）
            <textarea
              rows={4}
              maxLength={300}
              value={comment}
              onChange={e => input(e.target.value)}
              placeholder="哪个瞬间让你开心，或让你想放弃？"
            />
          </label>
          <div className="trial-btns">
            <Btn kind="primary" onClick={() => save()} disabled={!choice}>
              {portable ? '确认选择' : '提交选择'} <ArrowRight />
            </Btn>
          </div>
        </section>
      ) : (
        <section className="trial-intro">
          <div className="trial-emblem">
            <Check />
          </div>
          <h1>感谢试玩</h1>
          {portable ? (
            <>
              <p>
                下载{sent?.pick === 'exit' ? '退出记录' : '反馈文件'}
                后，请自行发回给邀请你试玩的人。没有任何数据自动上传。关闭页面或开始下一场会清空本次结果。
              </p>
              <div className="trial-btns">
                <Btn onClick={close}>开始下一场</Btn>
                <Btn kind="primary" onClick={() => sent && submit(sent)}>
                  下载反馈文件
                </Btn>
              </div>
            </>
          ) : (
            <>
              <p>选择已记录。请把设备交还给创作者。</p>
              <div className="trial-btns">
                <Btn kind="primary" onClick={close}>
                  返回实验室
                </Btn>
              </div>
            </>
          )}
        </section>
      )}
      {leaving && (
        <div className="scrim">
          <section className="modal exit-card" role="dialog" aria-label="结束试玩">
            <h3>提前退出试玩？</h3>
            <p>此次只会记作退出，不会计入偏好票。</p>
            <div className="trial-btns">
              <Btn onClick={() => confirm(false)}>继续试玩</Btn>
              <Btn kind="danger" onClick={() => save(true)}>
                确认退出
              </Btn>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
