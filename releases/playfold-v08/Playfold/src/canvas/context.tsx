import { createContext, useContext, type ComponentType } from 'react'
import {
  WandSparkles,
  Clapperboard,
  SlidersHorizontal,
  FileText,
  Route,
  Palette,
  Box,
  UserRound,
  Layers3,
  Columns2,
} from 'lucide-react'
import type { Spec } from '../bell/rules.ts'
import type { Book, NodeId, Mode, Page, Live } from './flow.ts'
import type { Lever, Review } from '../bell/review.ts'
export type Icon = ComponentType<{ size?: number; strokeWidth?: number; className?: string }>
export const nodeIcon: Record<NodeId, Icon> = {
  idea: FileText,
  loop: Route,
  art: Palette,
  map: Box,
  actor: UserRound,
  build: Layers3,
  test: Columns2,
}
export const modeIcon: Record<Mode, Icon> = {
  auto: WandSparkles,
  director: Clapperboard,
  pro: SlidersHorizontal,
}
export type Program = {
  spec?: Spec
  stage?: number
  box?: boolean
  route?: 'garden' | 'canal'
  practice?: boolean
  from?: { seed: number; trace: number[]; hard?: boolean; assisted?: boolean }
  demo?: boolean
  seed?: number
}
export type Pop =
  | 'create'
  | 'settings'
  | 'export'
  | 'process'
  | 'history'
  | 'instructions'
  | 'modes'
  | 'storage'
export type DeskContext = {
  b: Book
  edit: (fn: (current: Book) => Book) => void
  live?: Live
  goto: (page: Page) => void
  page: Page
  selected?: NodeId
  inspect: (id?: NodeId) => void
  scope: { zoom: boolean; change: (v: boolean) => void; preview: string; status: (message: string) => void }
  dialog: (pop?: Pop) => void
  play: (input?: Program) => void
  run: (kind?: 'produce' | 'review' | 'single', lever?: Lever, node?: NodeId) => void
  step: () => void
  watch: (index?: number) => void
  openBook: (id: string) => void
  insert: (b: Book) => void
  classic: (id?: string, make?: boolean) => void
  review?: Review
  see: (r: Review, review?: boolean) => void
  input?: string
  trace: (r: Review, driver: string) => void
}
export const LineContext = createContext<DeskContext | null>(null)
export function useLine() {
  const c = useContext(LineContext)
  if (!c) throw new Error('缺少创作画布')
  return c
}
