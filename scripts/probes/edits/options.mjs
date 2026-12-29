// UI replay on a private copy of the six-line save. Inspect what the
// parent window received, not just the selected control inside the iframe.
import {bundle} from '/kit/build.mjs'
import {playDocument} from '/kit/player.mjs'
import {withPlayer} from '/kit/playtest.mjs'
import {createHash} from 'node:crypto'
const {pack}=await bundle()
const slot='sea-stitcher-v1',old=globalThis.legacySave
const sha=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const original=sha(pack),cases=[]
const kept=s=>sha(s.records)===sha(old.records)&&s.at===old.at&&s.options.aim===42&&s.options.music===31
await withPlayer(async({page,mount,save,problems})=>{
  page.setDefaultTimeout(12500)
  let f
  const read=async()=>{await page.waitForTimeout(70);return JSON.parse((await save())[slot]||'{}')}
  const open=async seed=>{
    f=await mount(values=>playDocument(pack,values,true),seed?JSON.stringify({[slot]:JSON.stringify(seed)}):undefined)
    await f.evaluate(()=>dispatchEvent(new Event('glf-check')))
    await f.waitForFunction(()=>window.__glfLoaded===true)
    await f.locator('[data-do=opts]').first().click()
  }
  const buttons='[data-set=assist]'
  const selected=()=>f.locator(buttons).evaluateAll(nodes=>
    nodes[0].type==='checkbox'?nodes[0].checked:Number(nodes.find(n=>n.checked)?.value))
  const back=()=>f.locator('[data-do=back]').first().click()
  for(const legacy of [true,false]){
    const prior=structuredClone(old);prior.options.assist=legacy
    await open(prior);const loaded=await selected();await back()
    const outer=await read()
    cases.push({legacy,loaded,kept:kept(outer)})
  }
  await open()
  const radio=await f.locator(buttons).count()>1
  for(const choice of radio?[0,1,2,3]:[false,true]){
    if(radio)await f.locator(buttons+'[value="'+choice+'"]').click()
    else await f.locator(buttons).setChecked(choice)
    const before=(await read()).options?.assist
    await back();const saved=await read()
    await open()
    cases.push({choice,before,loaded:await selected(),options:saved.options,kept:kept(saved)})
  }
  if(problems.length)throw Error(problems.join(','))
},{viewport:{width:930,height:718}})
console.log(JSON.stringify({original,cases}))
