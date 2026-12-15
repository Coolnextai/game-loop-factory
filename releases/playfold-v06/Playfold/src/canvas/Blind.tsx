import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDownToLine, FileInput, Play, UsersRound } from 'lucide-react'
import { message, Btn } from '../components/ui.tsx'
import { PairRun } from '../bell/PairRun.tsx'
import { type Review } from '../bell/review.ts'
import {
  appendVotes,
  reasons,
  tally,
  tasks,
  verifyAnswer,
  type TaskKey,
  type Pair,
  type Vote,
} from '../bell/pair.ts'
import { releaseTrial } from './release.ts'
import { useLine } from './context.tsx'
import './blind.css'

export function Blind({ review: r }: { review: Review }) {
  const { b, edit } = useLine()
  const candidates = r.candidates.map((c, i) => ({ i, c })).filter(x => x.i && x.c.hold.proof)
  const [target, set] = useState(candidates.find(x => x.c.spec.voice === 'free')?.i ?? candidates[0]?.i ?? 0)
  const [scope, choose] = useState<TaskKey>('mirror'),
    [running, run] = useState<Pair>()
  const [busy, wait] = useState(false),
    [notice, say] = useState(''),
    [err, warn] = useState('')
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!running) return
    const host = document.querySelector<HTMLElement>('.fl-shell')
    if (!host) return
    const old = host.inert
    host.inert = true
    return () => {
      host.inert = old
    }
  }, [running])
  if (!candidates.length || !target) return null
  const pair = { base: r.candidates[0].spec, other: r.candidates[target].spec, scope }
  const stats = tally(b.votes ?? [], pair.base, pair.other, scope),
    letter = 'ABC'[target]
  function reset() {
    say('')
    warn('')
  }
  function accept(votes: Vote[]) {
    const next = appendVotes(b.votes || [], votes)
    if (next.added) edit(old => ({ ...old, votes: appendVotes(old.votes || [], votes).list }))
    say(
      '已核对 ' +
        votes.length +
        ' 份答卷，新增 ' +
        next.added +
        ' 份。' +
        (next.duplicates ? '重复 ' + next.duplicates + ' 份，未重复计入。' : ''),
    )
  }
  async function read(files: File[]) {
    reset()
    wait(true)
    try {
      if (files.length > 64) throw new Error('一次最多核对 64 份答卷。')
      const results: Vote[] = [],
        fails: string[] = []
      for (const f of files) {
        try {
          if (f.size > 256 * 1024) throw new Error('单份答卷超过 256 KB。')
          results.push(verifyAnswer(pair, JSON.parse(await f.text())))
        } catch (e) {
          fails.push(message(e))
        }
      }
      if (results.length) accept(results)
      if (fails.length) warn(fails.length + ' 份没有计入。' + fails[0])
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  async function save() {
    reset()
    wait(true)
    try {
      await releaseTrial(b.title, pair)
      say('已生成离线盲测 HTML。玩家完成两轮后可下载答卷，回到这里导入。')
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  const stop = busy || !!b.job
  return (
    <section className="fl-blind">
      <header>
        <h3>
          <UsersRound />
          双版盲测
        </h3>
        <span>{stats.total} 份有效答卷</span>
      </header>
      <p>哪一版让人更想再玩一局？用同一段、同一颗种子，各玩一次，隐藏版本名和脚本分数。</p>
      <div className="fl-blind-row">
        <select
          aria-label="盲测方案"
          value={target}
          disabled={stop}
          onChange={e => {
            reset()
            set(Number(e.target.value))
          }}
        >
          {candidates.map(({ i, c }) => (
            <option value={i} key={i}>
              A 案与 {'ABC'[i]} 案 · {c.label}
            </option>
          ))}
        </select>
        <select
          aria-label="盲测片段"
          value={scope}
          disabled={stop}
          onChange={e => {
            reset()
            choose(e.target.value as TaskKey)
          }}
        >
          {(Object.keys(tasks) as TaskKey[]).map(k => (
            <option key={k} value={k}>
              {tasks[k].name}
            </option>
          ))}
        </select>
        <i />
        <Btn
          icon={<Play />}
          kind="tint"
          onClick={() => {
            reset()
            run(pair)
          }}
          disabled={stop}
        >
          本机盲玩
        </Btn>
        <Btn icon={<ArrowDownToLine />} onClick={save} disabled={stop}>
          导出盲测
        </Btn>
        <input
          hidden
          ref={file}
          type="file"
          multiple
          accept=".json"
          onChange={e => {
            const f = Array.from(e.currentTarget.files || [])
            if (f.length) void read(f)
            e.currentTarget.value = ''
          }}
        />
        <Btn icon={<FileInput />} onClick={() => file.current?.click()} disabled={stop}>
          导入答卷
        </Btn>
      </div>
      {stats.total > 0 && (
        <div className="fl-votes">
          <b>想重玩 A　{stats.left}</b>
          <b>
            想重玩 {letter}　{stats.right}
          </b>
          <b>都一样　{stats.draws}</b>
          <span>{stats.reasonCounts.map(v => reasons[v.reason] + ' ' + v.count).join(' · ')}</span>
        </div>
      )}
      {stats.protectedBase && (
        <div className="fl-warn">本片段更偏好 A。下轮复验会阻止 {letter} 的同一套规则自动替换 A。</div>
      )}
      {!!notice && (
        <p role="status" className="fl-blind-info">
          {notice}
        </p>
      )}
      {!!err && (
        <div role="alert" className="fl-warn">
          {err}
        </div>
      )}
      <details>
        <summary>答卷如何影响下一轮</summary>
        <p>
          游戏在本机随机排列出场顺序。导入时逐帧重跑两版，核对片段、规则与结局指纹。重复的两段结果只计一次。工作区只保留选择、原因、耗时和校验摘要。
        </p>
        <p>
          同一对规则在同一片段中有至少 4 份明确选择，两种出场顺序都有记录，至少 75%
          更想再玩对照版时，后续自动评审会拒绝此替换。结果不会追溯改变历史版本。“都一样”单列。答卷数不代表独立人数，样本只用于提示风险。
        </p>
      </details>
      {running &&
        createPortal(
          <PairRun
            pair={running}
            cancel={() => run(undefined)}
            submit={answer => {
              try {
                accept([verifyAnswer(running, answer)])
              } catch (e) {
                warn(message(e))
              }
              run(undefined)
            }}
          />,
          document.body,
        )}
    </section>
  )
}
