// Keep the published JS intact. Control only the browser clock and input events.
import {withPlayer} from '/kit/playtest.mjs'
import {bundle} from '/kit/build.mjs'
import {playDocument} from '/kit/player.mjs'
import {createHash} from 'node:crypto'
const {pack}=await bundle()
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const slot='sea-stitcher-v1'
const trials=[]
for(const run of ["hold","lift","reverse"]){
 await withPlayer(async({page,problems,mount,save})=>{
  page.setDefaultTimeout(13000)
  const f=await mount(playDocument(pack,{},true))
  await f.evaluate(()=>{
   const tasks=new Map();let n=0,now=0
   window.requestAnimationFrame=cb=>{tasks.set(++n,cb);return n}
   window.cancelAnimationFrame=n=>tasks.delete(n)
   window.frames32=k=>{while(k--){now+=32;const pending=[...tasks.values()];tasks.clear();for(const f of pending)f(now)}}
   dispatchEvent(new Event('glf-check'))
   window.resetTime=()=>{now=performance.now()}
  })
  await f.waitForFunction(()=>window.__glfLoaded===true,null,{polling:60})
  await f.evaluate(()=>{resetTime();document.querySelector('[data-do=begin]').click();window.focus();frames32(2)})
  const k=page.keyboard;
  await k.press('r');await f.evaluate(()=>frames32(2));await k.press('f');await k.down('d');
  await f.evaluate(()=>frames32(32))
  if(run!=='hold')await k.up('d')
  if(run==='reverse')await k.down('a')
  const x=run==='reverse'?14:4
  await f.evaluate(n=>frames32(n),x);
  if(run==='reverse')await k.up('a')
  if(run!=='hold')await k.down('d')
  const rr=await f.evaluate(([max,key])=>{let frames=0;for(;frames<max;frames++){frames32(1);if(document.querySelector('#screen h2')||((frames%3===0)&&JSON.parse(localStorage.getItem(key)||'{}').records?.[0]))break;}
    return {frames,message:document.body.innerText.replace(/\s+/g,' ').slice(-195)}},[265-x-32,slot])
  await k.up('d');await page.waitForTimeout(100)
  const raw=await save(),data=JSON.parse(raw[slot]||'{}'),record=data.records?.[0]
  trials.push({run,line:record?.line,length:record?.short,seconds:record?.fast,options:data.options,...rr})
  if(problems.length)throw Error(problems.join(','))
},{viewport:{width:560,height:380}})
}
console.log(JSON.stringify({original:sha(pack),default:trials,problems:[]}))
