import { useState } from 'react'
import { ArrowUp, ArrowDown, Trash2, Plus, Download, Play, Undo2, ChevronRight } from 'lucide-react'
import { act, lookup, refName, shortName } from '../core/project.ts'
import { initialPlan, chapterVersion, compileCampaign, chapterPrompt, type Plan } from '../core/campaign.ts'
import { environment, has } from '../core/spec.ts'
import { spaceBack, urlFor } from '../runtime/art.ts'
import { useStudio } from '../studio.tsx'
import { deliver } from '../delivery.ts'
import { Badge, IconBtn, Btn, message, Switch } from './ui.tsx'

type Part = Plan['stages'][number]
type FieldProps = {
  name: string
  value: string
  change: (s: string) => void
  limit: number
  multi?: boolean
  seed?: boolean
}
function Field({ name, value, change, limit, multi, seed }: FieldProps) {
  const [empty, hold] = useState<string>()
  const props = {
    'aria-label': name,
    maxLength: limit,
    value: empty ?? value,
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => {
      const t = e.target.value
      if (!t.trim() || (seed && !/^[1-9]\d{0,5}$/.test(t))) hold(t)
      else {
        hold(undefined)
        change(t)
      }
    },
    onBlur: () => hold(undefined),
    className: 'chapter-input',
  }
  return (
    <label>
      <span>{name}</span>
      {multi ? <textarea rows={3} {...props} /> : <input {...props} inputMode={seed ? 'numeric' : 'text'} />}
    </label>
  )
}
export function Chapters() {
  const ui = useStudio(),
    { p, v, w, toast } = ui
  const plan = p.plan || initialPlan(p),
    stages = plan.stages
  const [active, select] = useState(0),
    [prev, undo] = useState<Plan[]>([]),
    [busy, wait] = useState(false)
  const i = Math.min(active, stages.length - 1)
  const ch = stages[i],
    src = lookup(p, chapterVersion(p, ch))!
  const logs = stages.reduce((n, c) => {
    const s = lookup(p, chapterVersion(p, c))!.spec
    return n + (has(s, 'archive') ? s.length : 0)
  }, 0)
  function store(next: Plan, restore = false) {
    try {
      compileCampaign(p, next)
      ui.patch(current => {
        const event = act('调整远征编排', next.stages.map(x => x.title).join(' · '), v.id)
        const prior = current.events[0]
        const replace = prior?.title === event.title && event.at - prior.at < 60000
        return { ...current, plan: next, events: [event, ...current.events.slice(replace ? 1 : 0, 4999)] }
      })
      undo(restore ? prev.slice(0, -1) : [...prev.slice(-24), plan])
    } catch (e) {
      toast(message(e))
    }
  }
  const update = (t: Partial<Part>) =>
    store({ ...plan, stages: stages.map((x, n) => (n === i ? { ...x, ...t } : x)) })
  const shift = (dir: number) => {
    const a = stages.slice()
    ;[a[i], a[i + dir]] = [a[i + dir], a[i]]
    store({ ...plan, stages: a })
    select(i + dir)
  }
  const add = () => {
    const n = stages.length
    const stage = {
      version: v.id,
      title: ('第 ' + (n + 1) + ' 章 · ' + environment(v.spec)).slice(0, 30),
      seed: ((v.spec.seed - 1 + 137 * n) % 999999) + 1,
      text: chapterPrompt(v.spec, n),
    }
    store({ ...plan, stages: [...stages, stage] })
    select(n)
  }
  const download = async () => {
    wait(true)
    try {
      await deliver('journey', p, v, w.library)
      toast('远征版已导出，可离线游玩。')
    } catch (e) {
      toast(message(e))
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="design-body chapter-body">
        <section className="design-section first">
          <h3>
            远征编排 <Badge>{stages.length} / 6 章</Badge>
            <div style={{ flex: 1 }} />
            <IconBtn
              label="撤销上次编排"
              disabled={!prev.length}
              onClick={() => store(prev[prev.length - 1], true)}
            >
              <Undo2 />
            </IconBtn>
            <IconBtn label="添加章节" disabled={stages.length >= 6} onClick={add}>
              <Plus />
            </IconBtn>
          </h3>
          <p>每章引用一个已保存的版本。通关后选择装备，效果持续到下一章结束。</p>
          <div className="chapter-list" role="group" aria-label="选择章节">
            {stages.map((x, n) => {
              const r = lookup(p, chapterVersion(p, x))!
              return (
                <button key={n} onClick={() => select(n)} aria-pressed={i === n}>
                  <span>{String(n + 1).padStart(2, '0')}</span>
                  <img alt="" src={urlFor(spaceBack(r.spec), w.library)} />
                  <b>{x.title}</b>
                  <small>
                    {x.follow ? '主 · ' : ''}
                    {refName(r)}
                  </small>
                  <ChevronRight size={14} />
                </button>
              )
            })}
          </div>
        </section>
        <section className="design-section" key={i + '-' + ch.version}>
          <h3>
            第 {i + 1} 章 <div style={{ flex: 1 }} />
            <IconBtn label="章节前移" disabled={!i} onClick={() => shift(-1)}>
              <ArrowUp />
            </IconBtn>
            <IconBtn label="章节后移" disabled={i === stages.length - 1} onClick={() => shift(1)}>
              <ArrowDown />
            </IconBtn>
            <IconBtn
              label="移除章节"
              disabled={stages.length === 2}
              onClick={() => {
                store({ ...plan, stages: stages.filter((_, n) => n !== i) })
                select(Math.min(i, stages.length - 2))
              }}
            >
              <Trash2 />
            </IconBtn>
          </h3>
          <label>
            <span>玩法与场景</span>
            <select
              disabled={!!ch.follow}
              aria-label="玩法与场景"
              value={src.id}
              className="chapter-input"
              onChange={e => {
                const t = lookup(p, e.target.value)!
                update({ version: t.id, seed: t.spec.seed })
              }}
            >
              {p.versions.map(r => (
                <option value={r.id} key={r.id}>
                  {shortName(r)}
                  {r.id === p.head ? ' · 主版本' : ''}
                </option>
              ))}
            </select>
          </label>
          <p>
            {environment(src.spec)} · {src.spec.length} 座中继 · 氧气 {src.spec.goal} 秒
          </p>
          <div className="auto-field chapter-follow">
            <span>跟随主版本</span>
            <Switch
              label="跟随主版本"
              on={!!ch.follow}
              toggle={follow => update({ version: src.id, follow })}
            />
          </div>
          {ch.follow && <p>下次试玩和导出会使用新的主版本，包括全自动采纳的改动。地图种子按本章设定。</p>}
          <div className="chapter-two">
            <Field name="章节名称" value={ch.title} limit={30} change={title => update({ title })} />
            <Field
              name="地图种子"
              value={String(ch.seed)}
              seed
              limit={6}
              change={n => update({ seed: Number(n) })}
            />
          </div>
          <Field name="任务简报" value={ch.text} multi limit={240} change={text => update({ text })} />
        </section>
        <section className="design-section">
          <h3>
            结局分支 <Badge>{logs ? logs + ' 份日志' : '单结局'}</Badge>
          </h3>
          <Field
            name="归航结局"
            value={plan.ending}
            multi
            limit={240}
            change={ending => store({ ...plan, ending })}
          />
          {logs > 0 ? (
            <Field
              name="找齐所有日志后"
              value={plan.secret}
              multi
              limit={240}
              change={secret => store({ ...plan, secret })}
            />
          ) : (
            <p>章节中开启航行日志后，可以为集齐日志的玩家设置隐藏结局。</p>
          )}
        </section>
      </div>
      <div className="design-foot chapter-foot">
        <div>
          <Btn icon={<Download />} onClick={download} loading={busy}>
            导出远征 HTML
          </Btn>
          <Btn kind="primary" icon={<Play />} onClick={() => ui.startVoyage(true)}>
            试玩远征
          </Btn>
        </div>
      </div>
    </>
  )
}
