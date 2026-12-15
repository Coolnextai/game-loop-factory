import { createContext, useContext, type ComponentType } from 'react'
import {
  Workflow,
  FlaskConical,
  HeartPulse,
  ChartNoAxesCombined,
  Columns2,
  History,
  Route,
  GalleryHorizontalEnd,
  FilePenLine,
  AudioLines,
  BookOpenText,
  Boxes,
  Footprints,
  UserRound,
  Layers,
  ShieldCheck,
  Repeat2,
  GitBranch,
  Image,
  Shell,
  ScanEye,
  CircleDot,
  Bird,
  Orbit,
  Gem,
  Hammer,
} from 'lucide-react'
import { type Line, type Pulse, type StageRecord } from './line.ts'
import { type Request, type Node } from './plan.ts'
import { type Axis, type Design, type Verb } from '../tide/design.ts'
import type { Fork } from './forks.ts'
import { type Approach } from '../tide/pilot.ts'
import { type Start } from '../tide/Player.tsx'
export const pages = {
  canvas: '创作画布',
  lab: '玩法实验室',
  fun: '乐趣评审',
  mechanics: '玩法设计',
  assets: '内容制作',
  parallel: '平行试玩',
  rsi: 'RSI 进化',
  versions: '版本',
}
export type Page = keyof typeof pages
export type Icon = ComponentType<{ size?: number; className?: string }>
export const pageIcons: Record<Page, Icon> = {
  canvas: Workflow,
  lab: FlaskConical,
  fun: HeartPulse,
  mechanics: Route,
  assets: GalleryHorizontalEnd,
  parallel: Columns2,
  rsi: Repeat2,
  versions: History,
}
export const nodeIcons: Record<Node, Icon> = {
  probe: Columns2,
  refine: Repeat2,
  scope: Route,
  code: Workflow,
  animate: Footprints,
  tech: Layers,
  hud: ScanEye,
  producer: FilePenLine,
  quest: Hammer,
  visual: Image,
  narrative: BookOpenText,
  cast: UserRound,
  enemies: Shell,
  sound: AudioLines,
  mix: GitBranch,
  map: Boxes,
  box: Footprints,
  build: Layers,
  audit: ShieldCheck,
  trial: ScanEye,
  rsi: ChartNoAxesCombined,
  echo: Orbit,
  counter: CircleDot,
  guide: Bird,
  salvage: Gem,
}
export type Dialog =
  | 'new'
  | 'order'
  | 'settings'
  | 'export'
  | 'projects'
  | 'modes'
  | 'storage'
  | 'tasks'
  | 'logs'
  | 'evidence'
  | 'help'
export type Play = (o?: Partial<Start>) => void
export type Custom = {
  a: string
  b: string
  frame?: number
  seed?: number
  same?: boolean
  fork?: Fork
  hesitate?: boolean
  repeat?: boolean
  strategy?: Approach
  second?: Approach
  white?: boolean
  round?: number
  axis?: Axis
  candidate?: number
}
export type DraftFocus = { kind: 'lab' | 'parallel' | 'fun' } | { kind: 'tasks'; node: Node }
export type MaterialDraft = {
  project: string
  base: string
  prompt: string
  wanted: import('../tide/media.ts').Medium[]
  files: import('../tide/media.ts').FileAsset[]
}
export type Info = {
  materialDraft?: MaterialDraft
  stageMaterial: (v?: MaterialDraft) => void
  p: Line
  live?: Pulse
  done: Line['deliveries']
  d: Design
  view: Page
  item: Node
  popup?: Dialog
  go: (page: Page, item?: Node) => void
  dialog: (id?: Dialog) => void
  inspect: (n: Node) => void
  reviewRound: (round: number, axis?: Axis, index?: number) => void
  compare: (cfg: Custom) => void
  custom?: Custom
  play: Play
  single: (v: Verb) => void
  step: () => void
  label: string
  actionable: boolean
  update: (fn: (p: Line) => Line) => boolean
  insert: (p: Line) => void
  fresh: (q?: Partial<Request>) => void
  defaults?: Partial<Request>
  run: (axis?: Axis) => void
  rewind: () => void
  review: boolean
  bookmark?: StageRecord
  stage: (d: Design, test?: boolean) => boolean
  sample: boolean
  rail: boolean
  drawer: boolean
  composing: boolean
  draftFocus?: DraftFocus
  seeDraft: (focus?: DraftFocus) => void
  conversation: { i: number; value?: string }
  toggleRail: (visible?: boolean) => void
  talk: (value?: string) => void
  advanced: (plan: import('./previewPlan.ts').AdvancedPlan) => void
  parameters?: import('./previewPlan.ts').AdvancedPlan
  level: import('./levels.ts').LevelFocus
  setLevel: (v: import('./levels.ts').LevelFocus) => void
  index: number
  pick: (i: number) => void
  inspection?: import('./line.ts').ReviewFocus
  showCreation: boolean
  openCreation: (visible: boolean) => void
  chooseTest: (review: import('./line.ts').ReviewFocus, stay?: boolean) => void
  pausedUI: boolean
}
export const Workshop = createContext<Info | null>(null)
export function useWorkshop() {
  const w = useContext(Workshop)
  if (!w) throw Error('缺少多玩法项目')
  return w
}
