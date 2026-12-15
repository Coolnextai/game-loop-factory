import { createRoot } from 'react-dom/client'
import { useRef, useState } from 'react'
import { RotateCcw, VolumeX, Volume2, Maximize, Play, Pause } from 'lucide-react'
import { Graphics } from './Graphics.tsx'
import { Voyage } from './Voyage.tsx'
import { validateCampaign } from './campaign.ts'
import { Stage } from './Stage.tsx'
import { type Runner, emptySnap } from './runner.ts'
import { type Release } from './package.ts'
import { goal, tips, verify } from '../core/spec.ts'

function Player() {
  const { spec: s, name } = (window as any).__RELEASE__ as Release
  verify(s)
  const r = useRef<Runner | null>(null)
  const [sound, enable] = useState(false),
    [snap, change] = useState(emptySnap),
    [full, expand] = useState(false)
  const playing = snap.phase === 'live'
  const toggle = () => {
    if (playing) r.current?.pause()
    else {
      r.current?.start()
      r.current?.c.canvas.focus()
    }
  }
  const mute = () => enable(!sound)
  return (
    <div className="player">
      <header>
        <h1>{name}</h1>
        <div className="actions">
          <button aria-label="重新开始" onClick={() => r.current?.reset()}>
            <RotateCcw />
          </button>
          <button aria-label="声音" onClick={mute}>
            {sound ? <Volume2 /> : <VolumeX />}
          </button>
          {s.kind === 'space' && <Graphics runner={r} status={snap.renderer} />}
          <button aria-label="全屏" onClick={() => expand(true)}>
            <Maximize />
          </button>
          {s.kind !== 'grow' && (
            <button className="start" onClick={toggle} disabled={!snap.ready}>
              {playing ? <Pause /> : <Play />}
              {playing
                ? '暂停'
                : snap.phase === 'hold'
                  ? '继续'
                  : snap.phase === 'finished'
                    ? '再来'
                    : '开始'}
            </button>
          )}
        </div>
      </header>
      <Stage
        s={s}
        images={window.__ART__!}
        runner={r}
        sound={sound}
        toggleSound={mute}
        onChange={change}
        full={full}
        leaveFull={() => expand(false)}
      />
      <footer>
        <b>{goal(s)}</b>
        <p>{tips(s)}</p>
      </footer>
    </div>
  )
}
const release = (window as any).__RELEASE__ as Release
if (release.campaign) validateCampaign(release.campaign)
createRoot(document.getElementById('root')!).render(
  release.campaign ? (
    <Voyage name={release.name} campaign={release.campaign} images={window.__ART__!} />
  ) : (
    <Player />
  ),
)
