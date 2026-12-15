import { createContext, useContext, type MutableRefObject } from 'react'
import type { Direction, Activity, Project, Revision, Mark, Space, Origin, Idea } from './core/project.ts'
import type { Spec, Locked, Kind } from './core/spec.ts'
import type { GamePointer } from './runtime/Stage.tsx'
import type { Boot } from './storage.ts'
import type { Model, Task, Answer } from './core/producer.ts'
import type { LiveJob } from './core/autopilot.ts'
import type { Trace } from './runtime/runner.ts'

export type Tab = 'studio' | 'lab' | 'history'
export type Focus = 'summary' | 'strategy' | 'players' | 'evolve' | 'manual'
export type Panel = 'flow' | 'producer' | 'design'
export type Dialog =
  | 'production'
  | 'reframe'
  | 'auto'
  | 'new'
  | 'settings'
  | 'export'
  | 'publish'
  | 'hotkeys'
  | 'branch'
  | 'info'
  | 'versions'
  | 'history'
  | 'rename'
  | 'memory'
  | 'share'
  | 'art'
  | 'storage'
  | 'discard'
export type CompareRequest = {
  a: string
  b: string
  style?: 'dual' | 'shared'
  third?: string
  explanation?: string
  trace?: Trace
  source?: string
  autostart?: boolean
  startAt?: number
}
export type Settings = {
  media?: import('./pipeline/materials.ts').ModelChoice
  model: Model
  token: string
  budget: number
  sound: boolean
  touch: boolean
}
export type ContextData = {
  pipeline: (id?: string, request?: Partial<import('./pipeline/plan.ts').Request>, focus?: 'lab') => void
  canvas: (id?: string, create?: boolean) => void
  diagram: (on: boolean, node?: import('./canvas/flow.ts').NodeId) => void
  editNode?: import('./canvas/flow.ts').NodeId
  flush: () => Promise<void>
  parallel: boolean
  openParallel: () => void
  showcase: () => void
  startVoyage: (
    fromDesign?: boolean,
    preview?: import('./core/campaign.ts').Plan,
    back?: CompareRequest,
  ) => void
  showChapters: boolean
  job?: LiveJob
  focus: Focus
  go: (f: Focus) => void
  peer: string
  setPeer: (id: string) => void
  w: Space
  p: Project
  v: Revision
  s: Spec
  runner: GamePointer
  boot: Boot
  tab: Tab
  panel: Panel
  settings: Settings
  modal?: Dialog
  busy: string
  mark?: Mark
  pinning: boolean
  error: string
  saveStatus: string
  navOpen: boolean
  setTab: (t: Tab) => void
  setPanel: (p: Panel) => void
  open: (d?: Dialog) => void
  toast: (t: string) => void
  track: (item: Activity) => void
  patch: (fn: (p: Project) => Project) => void
  workspace: (fn: (w: Space) => Space) => void
  select: (id: string, studio?: boolean) => void
  main: (id: string) => void
  changeProject: (id: string) => void
  branch: (
    d: Idea,
    source: Origin,
    extra?: { request?: string; reply?: string; tokens?: number; mark?: Mark; art?: Record<string, string> },
  ) => void
  ask: (text: string) => Promise<void>
  design: (task: Task) => Promise<Answer>
  cancel: () => void
  configure: (s: Partial<Settings>) => void
  compare: (v?: CompareRequest) => void
  blind: (a: string, b: string) => void
  tag: (m?: Mark) => void
  pin: (yes: boolean) => void
  showMap: (index?: number) => void
  island?: number
  draft?: Spec
  setDraft: (d?: Spec) => void
  lock: (f: Locked) => void
  create: (k: Kind, n: string, q: string, guide: Direction, automatic?: boolean) => Promise<void>
  importFile: (file: File) => Promise<void>
  retry: () => void
  promptRef: MutableRefObject<HTMLTextAreaElement | null>
  menu: (open: boolean) => void
}
export const Studio = createContext<ContextData | null>(null)
export function useStudio() {
  const s = useContext(Studio)
  if (!s) throw new Error('缺少工作区')
  return s
}
