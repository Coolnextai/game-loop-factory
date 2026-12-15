import type { Spec } from './rules.ts'
export type FleetStart =
  | 'duel'
  | 'port'
  | 'play'
  | 'film'
  | 'chapters'
  | 'campaign'
  | 'contact'
  | 'incident'
  | 'handover'
  | 'return'
  | 'carry'
type Settings = {
  spec: Spec
  slot?: string
  white?: boolean
  autostart?: FleetStart
  full?: () => void
  onState?: (screen: string) => void
  onError?: (code: string) => void
  onReady?: (layer: string) => void
  onResult?: (d: {
    spec: Spec
    route: 'return' | 'carry'
    grade: string
    left: number
    win: boolean
    signals: number
    rescued: number
    protocol: 'keep' | 'link'
    damage: number
    links: number
    manual: boolean
  }) => void
  onDuel?: (d: {
    spec: Spec
    tape: import('./duel.ts').Blackbox
    frames: number
    seconds: number
    p95ms: number
    over50: number
    renderer: string
    audio: boolean
  }) => void
  onHarbor?: (d: {
    spec: Spec
    tape: import('./harbor.ts').PortLog
    frames: number
    seconds: number
    p95ms: number
    over50: number
    audio: boolean
    renderer: string
  }) => void
  onFinish?: (d: {
    spec: Spec
    frames: number
    fps: number
    renderer: string
    audio: boolean
    win: boolean
    manual: boolean
    left: number
  }) => void
  blocked?: () => boolean
  canKey?: (e: KeyboardEvent) => boolean
}
export function mount(
  root: ShadowRoot,
  settings: Settings,
): {
  destroy(): void
  pause(): void
  screen: string
  modal: string
  paused: boolean
  toggleFilm(): void
}
