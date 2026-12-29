// Pause while turning. Compare the same held keys with and without changing
// the option. The observer only advances time and reads position and line.
import {bundle} from '/kit/build.mjs'
import {playDocument} from '/kit/player.mjs'
import {withPlayer} from '/kit/playtest.mjs'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const original=sha((await bundle()).pack)
const {pack}=await bundle(`
let advanceFrame
const requestAnimationFrame=cb=>{advanceFrame=cb}
${fs.readFileSync('game.js','utf8')}
;window.playerSample=n=>{
 while(n--)advanceFrame(prev+32)
 return {yaw:sim.p.yaw,pos:[sim.p.x,sim.p.z],line:sim.drawing?.line,choice:data.options.assist,state}
}`)
const cases=[]
for(const change of [false,true])await withPlayer(async({page,problems,mount})=>{
 page.setDefaultTimeout(12000)
 const f=await mount(playDocument(pack,{},true))
 await f.evaluate(()=>dispatchEvent(new Event('glf-check')))
 await f.waitForFunction(()=>window.playerSample!==undefined)
 const k=page.keyboard
 const step=n=>f.evaluate(n=>playerSample(n),n)
 const click=key=>f.locator('#screen [data-do='+key+']').first().click()
 async function trial(n){
  await k.down('s');await k.down('d');const status=await step(n)
  await k.up('d');await k.up('s')
  return status
 }
 const begin=async()=>{
  await k.press('r');await step(2)
  await k.press('f')
 }
 await click('begin');await step(2);await begin()
 const before=await trial(8)
 await k.press('Escape');await click('opts')
 if(change)await f.locator('input[data-set=assist][value="0"]').click()
 await click('back');await click('resume')
 const after=await step(0),continued=await trial(20)
 await k.press('f');await step(2);await begin()
 const next=await trial(28)
 cases.push({change,choices:[before.choice,after.choice,next.choice],lineKept:!!before.line?.length&&sha(before.line)===sha(after.line)&&sha(before.pos)===sha(after.pos),continued:continued.yaw,next:next.yaw,problems})
},{viewport:{width:920,height:656}})
console.log(JSON.stringify({original,cases}))
