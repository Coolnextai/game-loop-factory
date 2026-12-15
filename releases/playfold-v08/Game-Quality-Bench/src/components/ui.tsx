import { useEffect, useRef, type ReactNode, type ButtonHTMLAttributes } from 'react'
import { Check, ChevronDown, LoaderCircle, X, AlertTriangle, Info } from 'lucide-react'
import { type Revision, shortName } from '../core/project.ts'

export function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className={'brand' + (small ? ' small' : '')}>
      <svg
        viewBox="0 0 38 38"
        role="img"
        aria-label="Playfold 标志"
        width="35"
        height="35"
        fill="currentColor"
      >
        <path
          d="M3 6.8A3.8 3.8 0 0 1 8.6 3.5l23.6 12.7a3.1 3.1 0 0 1 0 5.6L19 28.9l-7.8-4.3 10.3-5.5L3 9Z"
          fill="#6E52DE"
        />
        <path d="M3 6.8A3.8 3.8 0 0 1 8.6 3.5l9.9 5.4-4.9 7.4L3 21.9Z" fill="#8C72F1" />
        <path d="M3 20.7 18.5 12v8.4L11 24.6l8 4.3-10.5 5.6A3.7 3.7 0 0 1 3 31.2Z" fill="#6045CF" />
        <path d="M3 20.7 18.5 12v8.4L3 29Z" fill="#8065EA" />
      </svg>
      {!small && <span>Playfold</span>}
    </span>
  )
}
export function Pico({ size = 32 }: { size?: number }) {
  return (
    <span className="pico" style={{ width: size, height: size }}>
      <svg viewBox="0 0 32 32" width="100%" height="100%" aria-hidden="true" shapeRendering="crispEdges">
        <path
          fill="#7256dd"
          d="M8 5h3v3H8zm13 0h3v3h-3zM11 8h3v3h4V8h3v3h4v3h3v9h-3v2h-4v-2H11v2H7v-2H4v-9h3v-3h4z"
        />
        <path fill="white" d="M10 15h3v5h-3zm9 0h3v5h-3z" />
        <path fill="#ab97fc" d="M4 17H2v4h2zm26 0h-2v4h2zM7 11h4v2H7z" />
      </svg>
    </span>
  )
}
export function Btn({
  children,
  className = '',
  icon,
  loading,
  kind = 'normal',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: ReactNode
  loading?: boolean
  kind?: 'normal' | 'ghost' | 'primary' | 'tint' | 'danger'
}) {
  return (
    <button
      type="button"
      className={'btn ' + kind + ' ' + className}
      {...props}
      disabled={props.disabled || loading}
    >
      {loading ? <LoaderCircle size={16} className="spin" /> : icon}
      {children}
    </button>
  )
}
export function IconBtn({
  label,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" className={'iconbtn ' + className} title={label} aria-label={label} {...props}>
      {children}
    </button>
  )
}
export function Switch({
  label,
  on,
  toggle,
  disabled,
}: {
  label: string
  on: boolean
  toggle: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <button
      role="switch"
      type="button"
      disabled={disabled}
      aria-checked={on}
      aria-label={label}
      className="toggle"
      onClick={() => toggle(!on)}
    >
      <i />
    </button>
  )
}
export function Modal({
  title,
  icon,
  children,
  footer,
  dismiss,
  width = 488,
  wide = false,
  description,
}: {
  title: string
  icon?: ReactNode
  description?: string
  children: ReactNode
  footer?: ReactNode
  dismiss: () => void
  width?: number
  wide?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const initial = useRef(dismiss)
  initial.current = dismiss
  useEffect(() => {
    const prev = document.activeElement as HTMLElement
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const d = ref.current!
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault()
        e.stopPropagation()
        initial.current()
      }
      if (e.key === 'Tab') {
        const nodes = Array.from(
          d.querySelectorAll<HTMLElement>(
            'button:not([disabled]),input:not([disabled]),textarea:not([disabled]),a[href],select:not([disabled]),[tabindex="0"]',
          ),
        ).filter(n => !!n.offsetWidth)
        if (!nodes.length) {
          e.preventDefault()
          return
        }
        const f = nodes[0],
          l = nodes.at(-1)
        if (e.shiftKey && (document.activeElement === f || document.activeElement === d)) {
          l?.focus()
          e.preventDefault()
        } else if (!e.shiftKey && document.activeElement === l) {
          f.focus()
          e.preventDefault()
        }
      }
    }
    document.addEventListener('keydown', key, true)
    const input = d.querySelector<HTMLElement>('[data-focus]')
    ;(input || d).focus({ preventScroll: true })
    return () => {
      document.body.style.overflow = old
      document.removeEventListener('keydown', key, true)
      prev?.focus({ preventScroll: true })
    }
  }, [])
  return (
    <div
      className="scrim"
      onMouseDown={e => {
        if (e.currentTarget === e.target) dismiss()
      }}
    >
      <div
        className={'modal' + (wide ? ' wide' : '')}
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ maxWidth: width }}
      >
        <header className="modal-head">
          <div>
            <h2>
              {icon}
              {title}
            </h2>
            {description && <p>{description}</p>}
          </div>
          <IconBtn label="关闭" onClick={dismiss}>
            <X />
          </IconBtn>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  )
}
export function Note({
  children,
  warn = false,
  success = false,
}: {
  children: ReactNode
  warn?: boolean
  success?: boolean
}) {
  return (
    <div className={'note' + (warn ? ' warning' : '') + (success ? ' positive' : '')}>
      {warn ? <AlertTriangle size={16} /> : success ? <Check size={16} /> : <Info size={16} />}
      <div>{children}</div>
    </div>
  )
}
export function RevisionSelect({
  versions,
  value,
  onChange,
  label,
  exclude,
  disabled,
}: {
  versions: Revision[]
  value: string
  onChange: (id: string) => void
  label: string
  exclude?: string
  disabled?: boolean
}) {
  return (
    <div className="select-wrap">
      <select
        disabled={disabled}
        aria-label={label}
        title={label}
        value={value}
        onChange={e => onChange(e.target.value)}
      >
        {versions.map(v => (
          <option value={v.id} key={v.id} disabled={v.id === exclude}>
            {shortName(v)}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </div>
  )
}
export function Badge({
  children,
  tone = 'grey',
}: {
  children: ReactNode
  tone?: 'grey' | 'green' | 'purple' | 'amber'
}) {
  return <span className={'badge ' + tone}>{children}</span>
}
export const fmtTime = (at: number) =>
  new Date(at).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
export const message = (e: unknown) => (e instanceof Error ? e.message : '操作未完成，请稍后重试。')
export function outside<T extends HTMLElement>(enabled: boolean, close: () => void) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!enabled) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const event = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    document.addEventListener('pointerdown', event)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', event)
      document.removeEventListener('keydown', key)
    }
  }, [enabled, close])
  return ref
}
