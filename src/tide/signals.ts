import type { Design } from './design.ts'
// Stroke and outline colours are used by the painter and by the offline swatch probe.
export const signals = {
  plain: { target: '#176889', alarm: '#d63c53', edge: '', answer: '#ffdb7b', stroke: 5, preview: 0 },
  ink: { target: '#a8f8fe', alarm: '#ff7568', edge: '#22354c', answer: '#ffdf77', stroke: 6, preview: 8 },
  stage: { target: '#d6fffa', alarm: '#ffbd91', edge: '#0a1328', answer: '#ffef94', stroke: 7, preview: 18 },
} as const
export const cue = (d: Design) => signals[d.signal]
export function luminance(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16)
  const linear = (u: number) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4)
  return (
    linear(((n >> 16) & 255) / 255) * 0.2126 +
    linear(((n >> 8) & 255) / 255) * 0.7152 +
    linear((n & 255) / 255) * 0.0722
  )
}
export function ratio(x: number, y: number) {
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
export function edgeContrast(d: Design, pixel: number, type: 'alarm' | 'target' = 'alarm') {
  const colors = cue(d)
  return Math.max(
    ratio(pixel, luminance(colors[type])),
    colors.edge ? ratio(pixel, luminance(colors.edge)) : 0,
  )
}
