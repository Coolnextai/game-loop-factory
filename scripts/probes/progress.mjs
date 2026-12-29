// Evidence for one archived work, never part of a brief, index or game.
// Run in a fresh /work via scripts/progress-controls.mjs. Only the test host
// loses access to the disk. Player code and the opaque iframe are unmodified.
import {createHash} from 'node:crypto';
import {observed} from '/kit/check.mjs';
import {bundle} from '/kit/build.mjs';
import {withPlayer} from '/kit/playtest.mjs';
import {playDocument} from '/kit/player.mjs';

const {pack,map}=await bundle(undefined,{trace:true});
const hash=createHash('sha256').update(JSON.stringify(pack)).digest('hex');
const source=Buffer.from(pack.js,'base64').toString('utf8');
const key='wm-express-1';
const old={coins:750,open:1,fin:0,sail:0,mail:0,paint:1,stamps:[0],sound:true,
  best:{0:{score:4300,time:58,medals:2}},chosen:1};
const valid={[key]:JSON.stringify(old)};
const result=await withPlayer(async({page,mount,save,problems})=>{
  page.setDefaultTimeout(10000);
  const open=async initial=>{
    const frame=await mount(playDocument(pack,initial,true),JSON.stringify(initial));
    const cdp=await page.context().newCDPSession(frame).catch(()=>page.context().newCDPSession(page));
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.startPreciseCoverage',{callCount:true,detailed:false});
    await frame.evaluate(()=>{
      // Observe transient labels as well as the final screen.
      globalThis.seenLabels=[];
      new MutationObserver(()=>{
        const hits=document.body.innerText.match(/正在保存|保存中|已保存|保存成功|保存失败|未保存|重试|无法保存/g)||[];
        for(const word of hits)if(!seenLabels.includes(word))seenLabels.push(word);
      }).observe(document.body,{childList:true,subtree:true,characterData:true});
      dispatchEvent(new Event('glf-check'));
    });
    await frame.waitForFunction(()=>globalThis.__glfLoaded===true);
    const calls=async()=>observed((await cdp.send('Profiler.takePreciseCoverage')).result,{map,source});
    const snapshot=()=>frame.evaluate(()=>document.body.innerText.replace(/\s+/g,' ').trim().slice(0,260));
    const action=id=>frame.locator('button[data-act="'+id+'"]:visible').first().click();
    await page.waitForTimeout(350);
    return {frame,calls,snapshot,action};
  };
  const a=await open(valid);
  const before=await a.snapshot(),start=await a.calls();
  // The real outer store throws. Both the synchronous post and the flush
  // request reach the same receiveSave used by the published player.
  await page.evaluate(()=>{
    const original=Storage.prototype.setItem;
    globalThis.refused=0;
    globalThis.fail=true;
    Storage.prototype.setItem=function(key,value){
      if(key==='check'&&globalThis.fail){
        globalThis.refused++;throw new DOMException('Store unavailable','QuotaExceededError');
      }
      return original.call(this,key,value);
    };
  });
  await a.action('shop');
  await a.action('buy0');
  await page.waitForTimeout(850);
  const failed=await a.snapshot(),onFailure=await a.calls();
  await a.action('buy1');
  await page.waitForTimeout(800);
  const afterSecond=await a.snapshot();
  const intact=(await save())[key]===valid[key];
  const rejected=await page.evaluate(()=>{globalThis.fail=false;return globalThis.refused;});
  const retry=a.frame.getByRole('button',{name:/重试|重新保存|再试一次/}).first();
  const canRetry=await retry.isVisible();
  if(canRetry)await retry.click();
  await page.waitForTimeout(850);
  const recovered=await a.snapshot(),onRetry=await a.calls();
  const labels=await a.frame.evaluate(()=>seenLabels);
  const persisted=await save();
  const b=await open(persisted);
  const reopened=await b.snapshot();
  await b.action('shop');
  const levels=await b.frame.locator('#shop .gauge').evaluateAll(list=>list.map(g=>g.querySelectorAll('i.on').length));
  const raw='{bad json';
  const c=await open({[key]:raw});
  const corrupt=await c.snapshot();
  // The old version still accepts the toggle. A replacement may explicitly
  // lock controls until the player acknowledges the damaged save.
  const sound=c.frame.locator('button[data-act=sound]:visible').first();
  const actionable=await sound.click({timeout:6500}).then(()=>true,()=>false);
  await page.waitForTimeout(550);
  const protectedData=(await save())[key]===raw;
  const d=await open({});
  const empty=await d.snapshot();
  await d.action('sound');
  await page.waitForTimeout(900);
  const fresh=await save();
  return {hash,old,before,start,failed,onFailure,afterSecond,intact,rejected,canRetry,recovered,onRetry,
    labels,persisted:JSON.parse(persisted[key]),reopened,levels,corrupt,actionable,protectedData,empty,
    fresh:fresh[key]?JSON.parse(fresh[key]):null,problems};
},{viewport:{width:960,height:640}});
console.log(JSON.stringify(result));
