// Render a repeatable matrix with the actual game painter in Chromium.
// Each entry is a calibrated reference, not a live measurement of an authored project.
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { images } from '../src/tide/art.ts'
import assert from 'node:assert/strict'
const assets = Object.fromEntries(
  images.map(k => [
    k,
    'data:image/webp;base64,' + readFileSync('public/assets/' + k + '.webp').toString('base64'),
  ]),
)
const code = await build({
  stdin: {
    contents: `
 import {fetchArt} from './src/tide/art.ts'
 import {base,verbs,scene} from './src/tide/design.ts'
 import {take,replay} from './src/tide/pilot.ts'
 import {check} from './src/pipeline/measure.ts'
 export async function make(){
   const a=await fetchArt()
   const canvas=document.createElement('canvas')
   canvas.width=960;canvas.height=540
   const c=canvas.getContext('2d',{willReadFrequently:true})
   const data={},points=[]
   for(const holdout of [0,1])for(const hero of ['courier','warden'])for(const sky of ['dawn','lunar','dusk'])for(const foe of ['moth','ray'])for(const main of verbs){
    const seed=holdout?719:257
    const d={...base,hero,main,side:verbs.filter(v=>v!==main),foe,story:'promise',form:'bond',cycle:'forge',sky,crossing:'fork',terrain:holdout?'terrace':'bank'}
    const reel=take(d,'keeper',seed)
    const seen=new Set()
    for(const e of reel.game.logs){
     if(e.kind!=='warn'||e.i===0||seen.has(e.i)||e.i===2)continue
     if([3,4,5].includes(e.i)&&sky!=='dawn'||e.i===5&&foe==='ray')continue
     seen.add(e.i)
     for(const off of [8,39]){
      const g=replay(d,seed,reel.trace,{},e.at+off)
      const backdrop=scene(d,g.stage.i,g.port)
      const group=[holdout,hero,backdrop,g.stage.enemy].join('.')
      const value=data[group]??={plain:[0,0,0],ink:[0,0,0],stage:[0,0,0]}
      for(const k of ['plain','ink','stage']){
       const score=check(c,g,a,k)
       if(!score||score.n===0)throw Error(group+' missing a reference warning')
       value[k][0]+=score.hit;value[k][1]+=score.n;value[k][2]++
       points.push([holdout,seed,hero,backdrop,g.stage.enemy,g.stage.verb,g.stage.i,g.t,k,score.hit,score.n,score.blocked,score.percent])
      }
     }
    }
   }
   return {data,points}
 }`,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  platform: 'browser',
  format: 'iife',
  globalName: 'reference',
  write: false,
})
const browser = await chromium.launch({ headless: true })
try {
  const p = await browser.newPage()
  await p.evaluate(x => (window.__BELL__ = x), assets)
  await p.addScriptTag({ content: code.outputFiles[0].text })
  const { data, points } = await p.evaluate(() => reference.make())
  const count = Object.keys(data).length
  assert.equal(count, 44)
  const dest = 'src/pipeline/frames.json'
  if (process.argv.includes('--check')) {
    const saved = JSON.parse(readFileSync(dest, 'utf8'))
    assert.deepEqual(Object.keys(data), Object.keys(saved))
    for (const [group, o] of Object.entries(data))
      for (const [key, v] of Object.entries(o)) {
        const [n, times, frames] = saved[group][key]
        assert.equal(times, v[1])
        assert.equal(frames, v[2])
        assert(Math.abs(v[0] - n) / times < 0.012, group + ' ' + key + ' changed')
      }
  } else writeFileSync(dest, JSON.stringify(data, null, 2) + '\n')
  const rows = [
    [
      '留出组',
      '种子',
      '主角',
      '背景',
      '敌人',
      '机制',
      '段落序号',
      '帧',
      '方案',
      '达标',
      '抽样',
      '疑似遮挡',
      '达标率',
    ],
    ...points,
  ]
  mkdirSync('build/tide-study', { recursive: true })
  writeFileSync(
    'build/tide-study/归潮-实机镜头校准.csv',
    '\ufeff' + rows.map(r => r.join(',')).join('\r\n') + '\r\n',
  )
  console.log(
    count,
    'groups',
    points.length,
    'rendered scene and signal checks',
    points.reduce((n, r) => n + r[10], 0),
    'sections',
  )
} finally {
  await browser.close()
}
