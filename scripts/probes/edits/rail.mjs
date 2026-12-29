import {bundle} from '/kit/build.mjs'
import {playDocument} from '/kit/player.mjs'
import {withPlayer} from '/kit/playtest.mjs'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
// Reopen in a new browser using only the outer store from the first one.
const old=globalThis.legacySave
const slot='sea-stitcher-v1',sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex'),original=sha((await bundle()).pack),src=fs.readFileSync('game.js','utf8')
const {pack}=await bundle(`
let nextProbe
const requestAnimationFrame=cb=>{nextProbe=cb}
${src}
window.stepProbe=n=>{
 let a=[];while(n--){nextProbe(prev+32);a.push([sim.p.x,sim.p.z,sim.p.v,sim.rail?.id??-1])}
 return {a,state,pos:[sim.p.x,sim.p.z],target:sim.target,nearby:sim.nearby?.type,ui:document.body.innerText.slice(-70)}
}`)
const cases=[],prior=globalThis.previousStore
let store
for (const run of prior?['lift']:['hold','lift']){
 let valid,legacy,start,fresh,outer;const errors=[]
 if(prior){outer=prior;fresh=JSON.parse(prior[slot])}
 for(const phase of prior?['reload']:['play','reload'])await withPlayer(async({page,mount,problems,save})=>{
  page.setDefaultTimeout(18000)
  const k=page.keyboard,initial={[slot]:JSON.stringify(old)}
  const mountGame=async input=>{
   const f=await mount(data=>playDocument(pack,data,true),input)
   await f.evaluate(()=>dispatchEvent(new Event('glf-check')))
   await f.waitForFunction(()=>window.stepProbe!==undefined)
   await f.evaluate(()=>{document.querySelector('[data-do=begin]').click();window.focus()})
   return f
  }
  const f=await mountGame(JSON.stringify(phase==='play'?initial:outer))
  const step=n=>f.evaluate(n=>window.stepProbe(n),n)
  const read=async()=>{await page.waitForTimeout(80);return JSON.parse((await save())[slot])}
  if(phase==='play'){
   start=await step(2);legacy=await read()
   valid=sha(legacy.records)===sha(old.records)&&sha(legacy.look)===sha(old.look)&&sha(legacy.found)===sha(old.found)&&legacy.at===old.at&&legacy.options.music===31&&legacy.options.aim===42
   await k.press('m')
   await f.evaluate(()=>{for(let i=0;i<6;i++)document.querySelector('[data-do=prev]').click();document.querySelector('[data-do=again]').click();window.focus()})
   await step(2);await k.press('f');await k.down('d');await step(32)
   if(run==='lift')await k.up('d')
   await step(4)
   if(run==='lift')await k.down('d')
   let finish=await step(275);await k.up('d')
   if(finish.state!=='result')throw Error('no result: '+JSON.stringify([finish.state,finish.ui]))
   await f.evaluate(()=>{document.querySelector('[data-do=sail]').click();window.focus()})
   await step(2)
   fresh=await read();outer=await save();errors.push(...problems);return
  }
  const spot=await step(2),saved=await read()
  await k.press('e')
  const riding=await step(44)
  const keep=sha(old.records.slice(1))===sha(saved.records.slice(1))&&saved.records[0].fast<=old.records[0].fast&&saved.records[0].short<=old.records[0].short
  if(prior){
   const kept=['records','look','at','found'].every(k=>sha(fresh[k])===sha(saved[k]))
   cases.push({kept,options:saved.options,record:sha(saved.records[0].line),rail:riding.a,problems})
   return
  }
  if(run==='lift')store=outer
  cases.push({run,valid,priorAt:start.target,legacyOpts:legacy.options,keep,record:sha(saved.records[0].line),reload:sha(fresh.records)===sha(saved.records),size:saved.records[0].line.length,spot:spot.nearby,rail:riding.a,problems:[...errors,...problems]})
 },{viewport:{width:560,height:380}})
}
console.log(JSON.stringify({original,cases,fixture:sha(old),store}))
