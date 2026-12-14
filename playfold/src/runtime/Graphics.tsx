import { useEffect, useState } from 'react'
import { Layers3 } from 'lucide-react'
import { renderModes, renderMode, setRenderMode, qualityEvent } from './space/quality.ts'
import type { GamePointer } from './Stage.tsx'

// A native selector supports mouse, keyboard, VoiceOver and the phone's option sheet.
export function Graphics({
  runner,
  status,
  expanded = false,
  disabled = false,
}: {
  runner?: GamePointer
  status?: string
  expanded?: boolean
  disabled?: boolean
}) {
  const [selected, choose] = useState(renderMode)
  useEffect(() => {
    const refresh = () => choose(renderMode)
    window.addEventListener(qualityEvent, refresh)
    return () => window.removeEventListener(qualityEvent, refresh)
  }, [])
  const reason =
    status === 'compatible'
      ? '兼容画面'
      : status === 'webgl2'
        ? '实时 3D'
        : status === 'mixed'
          ? '分屏适配'
          : '准备中'
  const title = '画质 · ' + renderModes[selected] + ' · ' + reason
  return (
    <label
      className={
        'pf-graphics iconbtn' +
        (status === 'compatible' || status === 'mixed' ? ' fallback' : '') +
        (expanded ? ' expanded' : '')
      }
      title={title}
    >
      <Layers3 size={17} />
      {expanded && <span>{reason}</span>}
      <select
        disabled={disabled}
        aria-label="画质"
        title={title}
        value={selected}
        onChange={e => {
          setRenderMode(e.target.value)
          runner?.current?.c.canvas.focus({ preventScroll: true })
        }}
      >
        <option disabled value="">
          当前画面 · {reason}
        </option>
        {Object.entries(renderModes).map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </label>
  )
}
