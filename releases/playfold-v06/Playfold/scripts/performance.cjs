const { chromium } = require('playwright'),
  fs = require('node:fs'),
  esbuild = require('esbuild')
;(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYFOLD_CHROMIUM || undefined,
    args: ['--enable-unsafe-swiftshader', '--enable-precise-memory-info'],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
    page.on('console', msg => console.log(msg.text().slice(0, 260)))
    page.on('pageerror', err => console.error(err))
    await page.route('http://localhost/**', r =>
      r.fulfill({ contentType: 'text/html', body: '<body></body>' }),
    )
    await page.goto('http://localhost/')
    await page.setContent(
      '<meta charset="utf-8"><body style="margin:0"><canvas width=1920 height=1080></canvas></body>',
    )
    const script = esbuild.buildSync({
      bundle: true,
      minify: true,
      write: false,
      stdin: {
        resolveDir: process.cwd(),
        contents: `
 import {draw} from './src/runtime/draw.ts';import {loadArt} from './src/runtime/art.ts';import {start,tick} from './src/core/play.ts';import {newSpace} from './src/core/project.ts';import {planner} from './src/core/planner.ts';
 const c=document.querySelector('canvas').getContext('2d',{alpha:false}),plans=[['jump',0],['rally',0],['rally',1],['rally',2],['grow',0]]
 const percentile=(v,p)=>Number([...v].sort((a,b)=>a-b)[Math.round((v.length-1)*p)].toFixed(3))
 function run(s,arts){
  const g=start(s),next=planner(g,1)
  return new Promise(resolve=>{
    const frameTimes=[],drawTimes=[]
    let last=0,boot=0,peak=0
    function loop(t){
      if(boot<36){draw(c,g,arts,boot++);requestAnimationFrame(loop);return}
      if(last)frameTimes.push(t-last)
      last=t
      const before=performance.now()
      tick(g,next())
      draw(c,g,arts)
      drawTimes.push(performance.now()-before)
      if(g.state.t%10===0)peak=Math.max(peak,performance.memory?.usedJSHeapSize||0)
      if(g.state.status!=='playing'||g.state.t>=5500){
         resolve({clockFrames:g.state.t,status:g.state.status,p50:percentile(frameTimes,.5),p95:percentile(frameTimes,.95),p99:percentile(frameTimes,.99),slow:frameTimes.filter(t=>t>33.4).length,cpuIssueP95:percentile(drawTimes,.95),jsHeapSamplePeak:peak||null})
         return
      }
      requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
  })
 }
 window.bench=async()=>{
 const w=newSpace(),all=[]
 for(const [kind,n]of plans){
  const v=w.list.find(p=>p.versions[0].spec.kind===kind).versions[n],a=await loadArt(v.spec)
  const result={name:v.title,...await run(v.spec,a)}
  console.log(JSON.stringify(result));all.push(result)
 }
 return all
 }`,
      },
    }).outputFiles[0].text
    const art = Object.fromEntries(
      ['sky', 'sunset', 'moon', 'tree', 'grass'].map(k => [
        k,
        'data:image/webp;base64,' + fs.readFileSync('public/assets/' + k + '.webp').toString('base64'),
      ]),
    )
    await page.evaluate(a => (window.__ART__ = a), art)
    await page.addScriptTag({ content: script })
    const results = await page.evaluate(() => window.bench())
    fs.mkdirSync('build', { recursive: true })
    fs.writeFileSync(
      'build/performance.json',
      JSON.stringify({ env: browser.version(), resolution: '1920x1080', results }, null, 2),
    )
    if (results.length !== 5 || results.some(v => v.status !== 'won'))
      throw new Error('Some benchmark playthroughs did not finish')
  } finally {
    await browser.close()
  }
})()
