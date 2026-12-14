import { createRoot } from 'react-dom/client'
import { SurveyPlayer } from './SurveyPlayer.tsx'
import { Player } from './Player.tsx'
import { checkDesign, type Design } from './design.ts'
import '@fontsource-variable/manrope'
const config = (window as Window & { __TIDE__?: { title: string; d: Design; blind?: Design } }).__TIDE__!
checkDesign(config.d)
createRoot(document.getElementById('root')!).render(
  config.blind ? <SurveyPlayer pair={{ a: config.d, b: config.blind }} /> : <Player start={config} />,
)
