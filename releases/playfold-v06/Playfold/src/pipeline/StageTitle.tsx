import type { ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { IconBtn } from '../components/ui.tsx'
import { useQuick } from './quickContext.tsx'
import type { ModuleKey } from './modulePlan.ts'
import type { Icon } from './context.tsx'
const entries: Record<string, ModuleKey> = {
  'AI 制作人': 'producer',
  玩法设计: 'mix',
  内容制作: 'scene',
  关卡白模: 'box',
  实机合成: 'build',
  平行推演: 'trial',
  自动进化: 'rsi',
}
export function Title({
  icon: I,
  name,
  meta,
  open,
  last,
}: {
  icon: Icon
  name: string
  meta?: string
  open?: () => void
  last?: ReactNode
}) {
  const editor = useQuick(),
    target = entries[name]
  return (
    <div className="pf-title" data-grab="true">
      <button
        onClick={target ? () => editor.open(target, open) : open}
        aria-pressed={target ? editor.active === target : undefined}
        disabled={!open}
      >
        <I />
        <b>{name}</b>
      </button>
      {meta && <span>{meta}</span>}
      <div />
      {last ||
        (open && (
          <IconBtn label={'展开' + name} onClick={open}>
            <ArrowUpRight />
          </IconBtn>
        ))}
    </div>
  )
}
