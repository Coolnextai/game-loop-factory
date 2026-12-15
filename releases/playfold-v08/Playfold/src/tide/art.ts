import { asset, files, loadArt, type Art, type Media } from '../bell/art.ts'

export const creatures = [
  'tidemoth',
  'tideray',
  'tidelight',
  'tidesmith',
  'tidekiln',
  'tideport',
  'tideletter',
] as const
export const images = [...files, ...creatures]
export type Animal = (typeof creatures)[number]
export type Atlas = Art & Record<Animal, HTMLImageElement>
declare global {
  interface Window {
    __TIDE_PACK__?: string
    __TIDE_PLAYER__?: string
  }
}
export function graphic(id: Media | Animal) {
  return asset(id as Media)
}
let library: Promise<Atlas> | undefined
export function fetchArt() {
  return (library ??= Promise.all([
    loadArt(),
    ...creatures.map(async k => {
      const im = new Image()
      im.src = graphic(k)
      await im.decode()
      return im
    }),
  ] as const)
    .then(([art, tidemoth, tideray, tidelight, tidesmith, tidekiln, tideport, tideletter]) => ({
      ...art,
      tidemoth,
      tideray,
      tidelight,
      tidesmith,
      tidekiln,
      tideport,
      tideletter,
    }))
    .catch(e => {
      library = undefined
      throw e
    }))
}
