import { useState } from 'react'
import { History, ChevronDown, CornerDownLeft } from 'lucide-react'
import { useWorkshop } from './context.tsx'
import { activeLab, installLab, letter } from './concepts.ts'
import { writeEvent } from './line.ts'
import { aimLabel } from './experience.ts'
import { remember } from './links.ts'
import { useStudio } from '../studio.tsx'
export function LabHistory({ busy }: { busy: boolean }) {
  const { p, update, pick } = useWorkshop()
  const { toast } = useStudio()
  const current = activeLab(p)
  const [expanded, toggle] = useState(false)
  if (!current) return null
  const drafts = p.drafts || []
  if (!drafts.length) return <span>第 {current.generation} 轮</span>
  return (
    <div className="iv-draft-list">
      <button
        className="iv-text"
        aria-expanded={expanded}
        onClick={() => toggle(x => !x)}
        title="查看玩法草案"
      >
        <History />第 {current.generation} 轮<ChevronDown />
      </button>
      {expanded && (
        <div
          role="region"
          aria-label="玩法草案"
          onKeyDown={e => {
            if (e.key === 'Escape') {
              toggle(false)
              e.stopPropagation()
            }
          }}
        >
          <div>
            <b>历史草案</b>
            <button className="iv-text" onClick={() => toggle(false)}>
              收起
            </button>
          </div>
          <p>保留最近八轮。切换草案只更新实验室，主线不会变化。</p>
          {drafts.map((row, i) => (
            <section key={i}>
              <strong>
                第 {row.generation} 轮　{'stats' in row ? '星台' : '风环'}
                {row.aim?.length ? ' · ' + aimLabel(row.aim) : ''}
              </strong>
              <p>{row.brief}</p>
              <div>
                {row.options.map((item, j) => (
                  <button
                    key={j}
                    disabled={busy || !!p.job}
                    title="载入这轮的全部玩法并选中该方案"
                    onClick={() => {
                      if (
                        update(x =>
                          writeEvent(
                            installLab(x, row),
                            ['mix'],
                            '重看第 ' + row.generation + ' 轮玩法',
                            item.name + ' · 主线未变',
                          ),
                        )
                      ) {
                        toggle(false)
                        pick(j)
                        remember(q => {
                          if (j > 0) q.set('idea', String(j + 1))
                          else q.delete('idea')
                        })
                        toast('已载入第 ' + row.generation + ' 轮草案。')
                      }
                    }}
                  >
                    <b>{letter(j)}</b> {item.name}
                    <CornerDownLeft />
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
