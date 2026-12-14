import { createRoot } from 'react-dom/client'
import { PairRun } from './PairRun.tsx'
import type { Pair } from './pair.ts'
import { Player } from './Player.tsx'
import { checkSpec, type Spec } from './rules.ts'
import '@fontsource-variable/manrope'
const config = (window as Window & { __BELL_GAME__?: { spec: Spec; name: string; pair?: Pair } })
  .__BELL_GAME__!
checkSpec(config.spec)
createRoot(document.getElementById('root')!).render(
  config.pair ? <PairRun pair={config.pair} /> : <Player spec={config.spec} title={config.name} />,
)
