import type { Frame } from './rules.ts'
export class Chart {
  width: number
  height: number
  constructor(canvas: HTMLCanvasElement)
  resize(w: number, h: number): void
  frame(f: Frame): void
  destroy(): void
}
