import { useState } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, Check, X, Play } from 'lucide-react'
import { combine, directory, lenses, measurePitches, type Pitch } from '../core/designer.ts'
import { defaultGoal, refName } from '../core/project.ts'
import { diff, labels } from '../core/spec.ts'
import { Catalog } from './Catalog.tsx'
import { useStudio } from '../studio.tsx'
import { Btn, Modal, message } from './ui.tsx'

export function Library({
  names,
  keep,
  close,
  preview,
}: {
  names: string[]
  keep: (names: string[]) => void
  close: () => void
  preview: (p: Pitch) => void
}) {
  const { s, p, v } = useStudio()
  const list = directory(s)
  const [waiting, work] = useState(false)
  const [text, set] = useState('')
  const [explore, browse] = useState(false)
  let issue = '',
    pitch: Pitch | undefined
  if (names.length) {
    try {
      pitch = combine(s, p.locks, names)
    } catch (e) {
      issue = message(e)
    }
  }
  const toggle = (name: string) =>
    keep(names.includes(name) ? names.filter(x => x !== name) : [...names, name])
  const tryout = () => {
    if (!pitch || waiting) return
    work(true)
    const [measured] = measurePitches(s, [pitch], p.priority || defaultGoal[s.kind])
    preview(measured)
  }
  const filter = list.filter(item => (item.title + item.hook + item.field).includes(text.trim()))
  return createPortal(
    <Modal
      title="玩法库"
      width={790}
      icon={<BookOpen />}
      description={
        explore
          ? labels[s.kind] +
            ' · 按 ' +
            refName(v) +
            ' 的规则和锁定项筛选。选中一项后可试跑，不会直接修改主版本。'
          : labels[s.kind] +
            ' · ' +
            list.length +
            ' 个方案。任选 1 至 3 个组合，在 ' +
            refName(v) +
            ' 上本地试跑。'
      }
      dismiss={close}
      footer={
        <div className="library-foot">
          <div className="library-chosen">
            {names.map(t => (
              <button key={t} aria-label={'取消 ' + t} onClick={() => toggle(t)}>
                {t} <X size={13} />
              </button>
            ))}
            {!names.length && <span className="help">已选 0 / 3</span>}
          </div>
          <div className={issue ? 'library-alert' : 'library-edit'} role="status">
            {issue ||
              (pitch && diff(s, pitch.spec).join(' · ')) ||
              (explore
                ? '选中搭配后会列出改动。每个搭配代表一组规则。'
                : '列表提供组合起点，预览后可以调整每项机制和数值。')}
          </div>
          <div className="library-ctas">
            <Btn onClick={close}>关闭</Btn>
            <Btn disabled={!pitch || waiting} kind="primary" icon={<Play />} onClick={tryout}>
              试跑并预览
            </Btn>
          </div>
        </div>
      }
    >
      <div className="concept-library">
        <div className="library-tools">
          <div className="segment">
            <button
              aria-pressed={!explore}
              onClick={() => {
                if (explore) set('')
                browse(false)
              }}
            >
              自由搭配
            </button>
            <button
              aria-pressed={explore}
              onClick={() => {
                if (!explore) set('')
                browse(true)
              }}
            >
              组合检索
            </button>
          </div>
          <input
            type="search"
            aria-label="搜索玩法"
            placeholder={explore ? '搜玩法或效果，多个关键词用空格分开' : '搜索名称或玩法描述'}
            maxLength={70}
            value={text}
            onChange={e => set(e.target.value)}
          />
        </div>
        {explore ? (
          <Catalog query={text} names={names} keep={keep} />
        ) : (
          <>
            {!filter.length && <p className="help">没找到匹配项。可以在设计师里输入想实现的规则。</p>}
            {lenses.map(lens => {
              const rows = filter.filter(x => x.field === lens)
              return rows.length ? (
                <section key={lens}>
                  <h3>{lens}</h3>
                  <div>
                    {rows.map(item => {
                      const on = names.includes(item.title)
                      return (
                        <button
                          key={item.title}
                          aria-pressed={on}
                          aria-label={item.title}
                          disabled={!on && names.length === 3}
                          onClick={() => toggle(item.title)}
                        >
                          <i>{on && <Check size={13} />}</i>
                          <div>
                            <b>{item.title}</b>
                            <p>{item.hook}</p>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </section>
              ) : null
            })}
          </>
        )}
      </div>
    </Modal>,
    document.body,
  )
}
