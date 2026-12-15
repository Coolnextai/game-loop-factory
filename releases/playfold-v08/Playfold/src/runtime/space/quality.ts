export const renderModes = {
  adaptive: '自动调节',
  fidelity: '高清 3D',
  smooth: '流畅 3D',
  compatible: '兼容画面',
} as const
export type RenderMode = keyof typeof renderModes
const field = 'playfold-render-mode-v1'
export const qualityEvent = 'playfoldqualitychange'
function readMode(): RenderMode {
  try {
    const v = localStorage.getItem(field)
    if (v && Object.hasOwn(renderModes, v)) return v as RenderMode
  } catch {
    /* Session-only when file storage is unavailable. */
  }
  return 'adaptive'
}
export let renderMode: RenderMode = readMode()
export function setRenderMode(value: string) {
  if (!Object.hasOwn(renderModes, value)) return
  renderMode = value as RenderMode
  try {
    localStorage.setItem(field, value)
  } catch {
    /* The current page keeps the selection. */
  }
  window.dispatchEvent(new Event(qualityEvent))
}
