// Fixed reference swatches from the shipped art. No screen access or outside image service.
import { chromium } from 'playwright'
import { writeFileSync, readFileSync } from 'node:fs'
const browser = await chromium.launch({ headless: true })
try {
  const p = await browser.newPage()
  const out = {}
  for (const [k, name] of Object.entries({
    dawn: 'bellsun',
    dusk: 'belldusk',
    lunar: 'bellnight',
    kiln: 'tidekiln',
    port: 'tideport',
  })) {
    out[k] = await p.evaluate(
      async url => {
        const im = new Image()
        im.src = url
        await im.decode()
        const c = document.createElement('canvas')
        c.width = 1280
        c.height = 720
        const pen = c.getContext('2d', { willReadFrequently: true })
        pen.drawImage(im, -18, -12, 1316, 744)
        const data = []
        for (let y = 300; y <= 540; y += 48)
          for (let x = 80; x < 1280; x += 80) {
            const px = pen.getImageData(x - 4, y - 4, 8, 8).data
            const mean = [0, 0, 0]
            for (let i = 0; i < px.length; i += 4) for (let j = 0; j < 3; j++) mean[j] += px[i + j] / 64
            data.push('#' + mean.map(n => Math.round(n).toString(16).padStart(2, '0')).join(''))
          }
        return data
      },
      'data:image/webp;base64,' + readFileSync('public/assets/' + name + '.webp').toString('base64'),
    )
  }
  const path = 'src/pipeline/swatches.json'
  if (process.argv.includes('--check')) {
    if (JSON.stringify(JSON.parse(readFileSync(path, 'utf8'))) !== JSON.stringify(out))
      throw Error('参考色发生变化。')
  } else writeFileSync(path, JSON.stringify(out) + '\n')
  console.log('Measured', Object.values(out).flat().length, 'reference patches from five backgrounds.')
} finally {
  await browser.close()
}
