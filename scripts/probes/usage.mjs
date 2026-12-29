// "steps" is supplied by the reader, in a fresh isolated workbox.
import {createHash} from 'node:crypto';
import {observed} from '/kit/check.mjs';
import {bundle} from '/kit/build.mjs';
import {withPlayer} from '/kit/playtest.mjs';
import {playDocument} from '/kit/player.mjs';

const {pack,map}=await bundle(undefined,{trace:true});
const hash=createHash('sha256').update(JSON.stringify(pack)).digest('hex');
const source=Buffer.from(pack.js,'base64').toString('utf8');
const result=await withPlayer(async({page,mount,problems})=>{
  const f=await mount(playDocument(pack,{},true));
  const cdp=await page.context().newCDPSession(f).catch(()=>page.context().newCDPSession(page));
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.startPreciseCoverage',{callCount:true,detailed:false});
  await f.evaluate(()=>dispatchEvent(new Event('glf-check')));
  await f.waitForFunction(()=>globalThis.__glfLoaded===true,null,{timeout:8000});
  const summary=async()=>f.evaluate(()=>document.body.innerText.trim().slice(0,240));
  const capture=async()=>observed((await cdp.send('Profiler.takePreciseCoverage')).result,{map,source});
  await page.waitForTimeout(600);
  const before=await summary(),start=await capture();
  await f.evaluate(()=>window.focus());
  for(const [op,value] of steps){
    if(op==='wait')await page.waitForTimeout(value);
    else if(op==='button')await f.getByRole('button',{name:value,exact:true}).click({timeout:5000});
    else if(op==='move'||op==='click')await page.mouse[op](...value);
    else await page.keyboard[op](value);
  }
  await page.waitForTimeout(240);
  const play=await capture(),after=await summary();
  await cdp.send('Profiler.stopPreciseCoverage');
  if(problems.length)throw Error(problems.slice(0,3).join('\n'));
  return {hash,before,after,start,play};
});
console.log(JSON.stringify(result));
