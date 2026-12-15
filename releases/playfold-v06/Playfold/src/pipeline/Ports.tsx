import { MessageCircleMore } from 'lucide-react'
import { mediaIcons } from './ClipPreview.tsx'
import { type ModuleKey, moduleNames } from './modulePlan.ts'
import { useQuick } from './quickContext.tsx'
import { useWorkshop } from './context.tsx'

export function Ports({ expanded = false }: { expanded?: boolean }) {
  const editor = useQuick(),
    { p } = useWorkshop()
  const keys = expanded
    ? (['narrative', 'prop', 'motion', 'fx', 'music', 'sfx', 'voice'] as const)
    : (['motion', 'fx', 'music', 'sfx'] as const)
  return (
    <div className="qe-ports" aria-label="内容生成模块">
      {keys.map(k => {
        const Icon = k === 'narrative' ? MessageCircleMore : mediaIcons[k]
        const applied = k === 'narrative' ? p.d.episode : p.d.materials?.[k]
        const title =
          k === 'narrative' ? '剧情' : k === 'prop' ? '道具' : k === 'voice' ? '配音' : moduleNames[k]
        const draft = editor.scratch[k as ModuleKey]
        return (
          <button
            type="button"
            key={k}
            data-port={k}
            aria-pressed={editor.active === k}
            title={'编辑' + moduleNames[k]}
            aria-label={'编辑' + moduleNames[k]}
            onClick={() => editor.open(k)}
          >
            <Icon />
            <span>{title}</span>
            {(draft?.file || draft?.design || applied) && (
              <i
                data-draft={draft?.file || draft?.design ? true : undefined}
                aria-label={draft?.file || draft?.design ? '草稿' : '已应用'}
              />
            )}
          </button>
        )
      })}
    </div>
  )
}
