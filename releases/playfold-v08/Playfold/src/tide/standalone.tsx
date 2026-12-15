import { installMedia, type FileAsset } from './media.ts'
import { createRoot } from 'react-dom/client'
import { SurveyPlayer } from './SurveyPlayer.tsx'
import { Player } from './Player.tsx'
import { checkDesign, type Design } from './design.ts'
import '@fontsource-variable/manrope'
const config = (
  window as Window & { __TIDE__?: { title: string; d: Design; blind?: Design; custom?: FileAsset[] } }
).__TIDE__!
checkDesign(config.d)
function openGame() {
  createRoot(document.getElementById('root')!).render(
    config.blind ? <SurveyPlayer pair={{ a: config.d, b: config.blind }} /> : <Player start={config} />,
  )
}
void installMedia(config.custom).then(openGame, openGame)
