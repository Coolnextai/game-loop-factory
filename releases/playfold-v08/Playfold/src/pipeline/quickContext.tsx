import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { FileAsset, Medium } from '../tide/media.ts'
import { fingerprint, type Design } from '../tide/design.ts'
import { voiceLine } from '../tide/voice.ts'
import { useWorkshop } from './context.tsx'
import { isModule, type ModuleKey, type NodeCandidate } from './modulePlan.ts'
import { remember } from './links.ts'
import { useStudio } from '../studio.tsx'
import { pickTool } from './materials.ts'

export function mediaBase(d: Design, kind: Medium) {
  // File generation uses the prompt and model. Only recorded speech also depends on the game script.
  return JSON.stringify([kind, d.materials?.[kind], kind === 'voice' ? voiceLine(d) : undefined])
}
export type Scratch = {
  tool?: string
  text?: string
  file?: FileAsset
  design?: NodeCandidate
  base?: string
  before?: boolean
}
type Prepared = { trigger: string; file: FileAsset }
type QuickState = {
  active?: ModuleKey
  open: (k: ModuleKey, detail?: () => void) => void
  detail?: () => void
  expand: (kind: Medium) => void
  initial?: Medium
  side: 'left' | 'right'
  preserveOnFork: () => void
  close: (restore?: boolean) => void
  scratch: Partial<Record<ModuleKey, Scratch>>
  store: (key: ModuleKey, value?: Scratch) => void
  stage: (file: FileAsset, trigger: string) => void
  prepared: Partial<Record<Medium, Prepared>>
}
const Room = createContext<QuickState | null>(null)
export function useQuick() {
  const value = useContext(Room)
  if (!value) throw Error('缺少节点编辑上下文。')
  return value
}
export function QuickProvider({ children }: { children: ReactNode }) {
  const w = useWorkshop()
  const { settings } = useStudio()
  const [active, set] = useState<ModuleKey | undefined>(() => {
    const s = new URLSearchParams(location.search).get('edit')
    return isModule(s) ? s : undefined
  })
  const [initial, expand] = useState<Medium>()
  const [side, setSide] = useState<'left' | 'right'>('right')
  const detail = useRef<(() => void) | undefined>(undefined)
  const [scratch, write] = useState<QuickState['scratch']>({})
  const [prepared, attach] = useState<QuickState['prepared']>({})
  const opener = useRef<HTMLElement | null>(null)
  const identity = w.composing ? 'idea' + w.conversation.i : w.p.id
  const prev = useRef(identity)
  const fork = useRef(false)
  const newDraft = useRef(w.materialDraft)
  const store = useCallback(
    (key: ModuleKey, value?: Scratch) => write(saved => ({ ...saved, [key]: value })),
    [],
  )
  const close = useCallback((restore = true) => {
    set(undefined)
    remember(q => q.delete('edit'))
    const el = opener.current
    opener.current = null
    if (restore && el)
      requestAnimationFrame(() => {
        if (el.isConnected && !el.closest('[inert]')) el.focus({ preventScroll: true })
      })
  }, [])
  const open = useCallback((key: ModuleKey, expand?: () => void) => {
    detail.current = expand
    const el = document.activeElement
    if (el instanceof HTMLElement && !el.closest('.qe-panel')) {
      opener.current = el
      const area = el.closest('.pf-area')?.getBoundingClientRect()
      const x = el.getBoundingClientRect()
      setSide(area && area.width > 785 && x.right > area.right - 342 ? 'left' : 'right')
    }
    set(key)
    remember(q => q.set('edit', key))
  }, [])
  useLayoutEffect(() => {
    if (prev.current !== identity) {
      prev.current = identity
      if (!fork.current) write({})
      fork.current = false
      attach({})
      close(false)
    }
  }, [identity, close])
  useEffect(() => {
    if (w.view === 'canvas') expand(undefined)
    if (active && (w.view !== 'canvas' || w.review || !!w.draftFocus)) close(false)
  }, [active, w.view, w.review, !!w.draftFocus, close])
  useEffect(() => {
    const draft = w.materialDraft
    if (!draft) {
      newDraft.current = undefined
      return
    }
    if (newDraft.current === draft || draft.base !== fingerprint(w.p.d)) return
    newDraft.current = draft
    for (const k of draft.wanted) {
      const file = draft.files.find(f => f.kind === k)
      const system =
        k === 'voice' && file?.model.endsWith(' · 系统中文')
          ? file.model.startsWith('Eddy')
            ? 'system-eddy'
            : 'system-tingting'
          : undefined
      store(k, {
        text: draft.prompt,
        tool: system || pickTool(k, draft.prompt, settings.media).id,
        file,
        base: mediaBase(w.p.d, k),
      })
    }
    if (draft.wanted[0]) open(draft.wanted[0])
  }, [w.materialDraft, w.p.id, open, store])
  useEffect(() => {
    if (!active || w.pausedUI) return
    const handle = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented) return
      if (e.key === 'Escape') {
        if ((e.target as Element)?.closest?.('.td-player')) return
        e.preventDefault()
        e.stopPropagation()
        close()
      }
    }
    window.addEventListener('keydown', handle, true)
    return () => window.removeEventListener('keydown', handle, true)
  }, [active, w.pausedUI, close])
  return (
    <Room.Provider
      value={{
        active,
        open,
        close,
        detail: detail.current,
        expand,
        initial,
        side,
        preserveOnFork: () => {
          fork.current = w.sample
        },
        scratch,
        store,
        prepared,
        stage: (file, trigger) => attach(v => ({ ...v, [file.kind]: { file, trigger } })),
      }}
    >
      {children}
    </Room.Provider>
  )
}
