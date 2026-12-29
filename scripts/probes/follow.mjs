import {observed} from '/kit/check.mjs'
import {bundle} from '/kit/build.mjs'
import {playDocument} from '/kit/player.mjs'
import {withPlayer} from '/kit/playtest.mjs'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
// Runs inside a discarded container, never in the author kit or a release.
// Check the real deliverable before installing a clock and a read-only probe.
const original=sha((await bundle()).pack)
const src=fs.readFileSync('game.js','utf8')
const {pack,map}=await bundle(`
let nextProbe
const requestAnimationFrame=cb=>{nextProbe=cb}
${src}
;window.readAspect=()=>cam.aspect
;window.readFrame=()=>{
 nextProbe(prev+32)
 const {x,y,z,yaw,v,turn}=sim.p
 return [x,y,z,yaw,v,turn,...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov,cam.aspect,sim.drawing?1:0]
}`,{trace:true})
// Produce a throwaway save with the jump unlocked. No player save is loaded.
const seedPack=globalThis.legacySave?null:(await bundle(`
import {fresh,Voyage} from './voyage.js'
import {jobs,sample} from './bay.js'
const v=new Voyage(fresh())
for(let j of jobs.slice(0,3)){
 v.lock=0;v.go(j.id);v.start()
 let i=0;while(v.drawing&&i++<1500){
  let d=sample(j,v.drawing.dist).seg.cmd
  v.keys={KeyW:true,KeyD:d===1,KeyA:d===-1}
  v.step(1/60)
 }
}
v.data.pos={x:-13,z:69,yaw:0}; v.data.played=true; v.data.at=3
window.demo=v.data`)).pack
const result=await withPlayer(async({page,problems,mount})=>{
 page.setDefaultTimeout(20000)
 const k=page.keyboard,m=page.mouse;
 let fixture=globalThis.legacySave
 if(!fixture){
  const seedPage=await mount(playDocument(seedPack))
  await seedPage.waitForFunction(()=>window.demo)
  fixture=await seedPage.evaluate(()=>window.demo)
  assert.equal(fixture.records.filter(Boolean).length,3)
 }
 // Rows: phase, xyz, yaw, speed, steering, eye xyz, rotation xyzw, fov, aspect, drawing.
 const trail=[],pictures={};
 let f,cdp
 async function advance(step,n){
  let rows=await f.evaluate(n=>{const a=[];while(n--)a.push(window.readFrame());return a},n)
  assert.ok(rows.flat().every(Number.isFinite))
  trail.push(...rows.map(row=>[step,...row]))
  const frameHash=await f.evaluate(()=>{
   const cv=document.querySelector('canvas'),data=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data
   let h=2166136261;for(let i=0;i<data.length;i++)h=Math.imul(h^data[i],16777619)
   return h>>>0
  })
  pictures[step]=frameHash
 }
 async function load(data){
  f=await mount(playDocument(pack,data,true))
  cdp=await page.context().newCDPSession(f).catch(()=>page.context().newCDPSession(page))
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.startPreciseCoverage',{callCount:true,detailed:false})
  await f.evaluate(()=>dispatchEvent(new Event('glf-check')))
  await f.waitForFunction(()=>window.readFrame!==undefined)
  await f.locator('[data-do=begin]').first().click({force:true})
  await f.locator('body').evaluate(()=>window.focus())
  await f.locator('#mission').waitFor({state:'attached'})
 }
 async function capture(){
  const {result}=await cdp.send('Profiler.takePreciseCoverage')
  return observed(result,{map,source:Buffer.from(pack.js,'base64').toString('utf8')})
 }
 await load({})
 const init=await capture()
 await advance('spawn',2)
 await k.down('w');await advance('forward',11)
 await k.down('d');await advance('turn',10);await k.up('d')
 await m.move(365,241);await m.down({button:'right'});await m.move(502,186,{steps:4})
 await advance('drag',3);await m.up({button:'right'});await advance('recenter',16);await k.up('w')
 await k.press('r');await advance('reset',2);await k.press('f');await k.down('d');await advance('action',12);await k.up('d')
 await k.press('f');await advance('cancel',7)
 const active=await capture()
 await cdp.detach()
 await load({'sea-stitcher-v1':JSON.stringify(fixture)})
 await advance('block',2);await k.down('w');await advance('clear',22);
 await k.press('Space');await advance('air',15);await advance('land',23);await k.up('w')
 await page.setViewportSize({width:362,height:556})
 await f.waitForFunction(()=>window.readAspect()<1,null,{polling:50})
 await advance('portrait',3)
 const later=await capture()
 await cdp.detach()
 const at=s=>trail.findLast(r=>r[0]===s)
 assert.ok(at('forward')[3]<at('spawn')[3]-1 && at('turn')[4]>.4,'必须滑动和转弯')
 assert.ok(at('drag')[8]>at('turn')[8]+1 && at('recenter')[8]<at('drag')[8]-1,'拖动与回正')
 assert.ok(at('action')[16]===1 && at('action')[8]>at('reset')[8]+3 && at('cancel')[16]===0,'起针与收回')
 assert.ok(at('block')[8]>at('clear')[8]+3 && at('air')[2]>1 && at('land')[2]===0,'遮挡、离开、起落')
 assert.ok(at('portrait')[15]<1 && at('land')[15]>1,'窄屏')
 assert.equal(problems.length,0,problems.join(' '))
 assert.ok(init && active && later,'没有取得浏览器调用记录')
 return {original,fixture:sha(fixture),trail,pictures,init,active,later}
},{viewport:{width:720,height:432}})
console.log(JSON.stringify(result))
