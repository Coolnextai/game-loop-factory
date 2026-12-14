import { useState, useRef, useEffect, useMemo } from 'react'
import { fetchArt, type Atlas } from './art.ts'
import { type Layer, paint } from './paint.ts'
import { type Game, tick, create, clamp } from './world.ts'
import { type Take, take } from './pilot.ts'
import { type Design, type Verb, alone, playbooks } from './design.ts'
export function useAtlas() {
  const [a, set] = useState<Atlas>(),
    [error, bad] = useState(false)
  useEffect(() => {
    let wait = true
    fetchArt()
      .then(assets => {
        if (wait) set(assets)
      })
      .catch(() => {
        if (wait) bad(true)
      })
    return () => {
      wait = false
    }
  }, [])
  return { a, error }
}
// Seeking advances a reusable world from the nearest already drawn frame, with deterministic rewind.
export function still(reel: Take, n: number, cached?: Game) {
  const end = Math.max(0, Math.min(reel.trace.length, Math.floor(n)))
  const g = cached && cached.t <= end ? cached : create(reel.d, reel.seed, reel.entry)
  for (let i = g.t; i < end; i++) tick(g, reel.trace[i])
  return g
}
export function Film({
  reel,
  frame,
  options = {},
  label,
  width = 896,
  crop,
}: {
  reel: Take
  frame: number
  options?: Layer
  label?: string
  width?: number
  crop?: Verb
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { a, error } = useAtlas()
  const cursor = useMemo<{ game?: Game }>(() => ({}), [reel])
  useEffect(() => {
    if (!a || !canvas.current) return
    const c = canvas.current.getContext('2d')
    if (!c) return
    const game = (cursor.game = still(reel, frame, cursor.game))
    c.save()
    if (crop) {
      // Character close-ups are cropped from an actual run of this prototype.
      const [factor, px, py] = focusOf(game, crop)
      const focus = (v: number, d: number) => clamp(v, d / (2 * factor), d - d / (2 * factor))
      c.translate(c.canvas.width / 2, c.canvas.height / 2)
      c.scale(factor, factor)
      c.translate((-focus(px, 1280) * c.canvas.width) / 1280, (-focus(py, 720) * c.canvas.height) / 720)
    }
    paint(c, game, a, options)
    c.restore()
    canvas.current.dataset.frame = String(game.t)
    canvas.current.dataset.room = String(game.stage.i)
    canvas.current.dataset.x = String(Math.round(game.x))
  }, [reel, frame, a, width, options.box, options.split, options.quiet, options.compact, options.hud, crop])
  if (error) return <span role="alert">素材未加载，请重新打开</span>
  return (
    <canvas
      aria-label={label || playbooks[reel.d.main].name + '实机镜头'}
      ref={canvas}
      width={width}
      height={Math.round((width * 9) / 16)}
      className="td-film"
    />
  )
}
function focusOf(g: Game, v: Verb) {
  switch (v) {
    case 'guide':
      return [3.14, (g.x + g.bird) / 2, (395 + g.y - 76) / 2]
    case 'counter':
      return [2.87, g.center, g.stage.height - 107]
    case 'echo':
      return [2.38, (g.x + g.stage.marks[0]) / 2, (g.stage.height + g.y) / 2 - 79]
    case 'salvage':
      return [2.56, g.x + 98, g.y - 97]
  }
}
export function heroMoment(r: Take, v: Verb) {
  const at = (kind: string, n = 0) => r.game.logs.filter(e => e.kind === kind)[n]?.at
  const choices = {
    guide: (at('chain') ?? 0) + 21,
    counter: (at('bell') ?? at('warn') ?? 78) + 8,
    echo: (at('chain') ?? 0) + 38,
    salvage: (at('pick', 2) ?? at('pick') ?? 50) + 7,
  }
  return Math.min(r.trace.length, choices[v])
}
export function soloReel(d: Design, v: Verb) {
  return take(alone(d, v), 'keeper', 17, { room: 1, solo: true })
}
export function keyFrame(reel: Take, i = 1) {
  const first = reel.game.logs.find(x => x.i === i && x.kind === 'begin')?.at || 0
  const impact = reel.game.logs.find(x => x.at >= first && x.kind === 'warn')?.at
  return Math.min(reel.trace.length, (impact ?? first + 43) + 21)
}
export function useFrame(reel: Take, n: number) {
  const cursor = useMemo<{ game?: Game }>(() => ({}), [reel])
  return (cursor.game = still(reel, n, cursor.game))
}
export function useTransport(total: number, start = 0, speed = 1) {
  const [t, set] = useState(start),
    [play, toggle] = useState(false)
  const current = useRef(t)
  current.current = t
  useEffect(() => {
    if (!play) return
    let id = 0,
      then = performance.now(),
      value = current.current
    if (value >= total) value = 0
    const update = (now: number) => {
      if (document.visibilityState === 'visible')
        value = Math.min(total, value + Math.max(0, Math.min(140, now - then)) * 0.06 * speed)
      then = now
      set(Math.floor(value))
      if (value === total) toggle(false)
      else id = requestAnimationFrame(update)
    }
    id = requestAnimationFrame(update)
    return () => cancelAnimationFrame(id)
  }, [play, speed, total])
  return {
    t: Math.min(t, total),
    play,
    toggle,
    seek: (i: number) => {
      toggle(false)
      set(Math.min(total, Math.max(0, i)))
    },
  }
}
