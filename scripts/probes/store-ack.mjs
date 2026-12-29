// Probe a storage API in the real player bridge without any game scripts.
// This reader only gets a fresh iframe and a temporary browser store.
import {bundle} from '/kit/build.mjs';
import {playDocument} from '/kit/player.mjs';
import {withPlayer} from '/kit/playtest.mjs';

const {pack}=await bundle(`
import {jsonSlot} from '#act/jsonSlot';
const slot=jsonSlot(localStorage,'entry');
window.inspectEntry=()=>slot.read();
window.saveEntry=v=>slot.commit(v);
`);
const result=await withPlayer(async({page,mount,save,problems})=>{
  const old={entry:JSON.stringify({revision:1})};
  const frame=await mount(playDocument(pack,old),JSON.stringify(old));
  await frame.waitForFunction(()=>globalThis.__glfLoaded===true);
  await page.evaluate(()=>{
    const set=Storage.prototype.setItem;
    window.deny=true;
    Storage.prototype.setItem=function(key,value){
      if(key==='check'&&window.deny)throw new DOMException('Rejected','QuotaExceededError');
      return set.call(this,key,value);
    };
  });
  const before=await frame.evaluate(()=>window.inspectEntry());
  const failure=await frame.evaluate(()=>window.saveEntry({revision:2}));
  const after=await frame.evaluate(()=>window.inspectEntry()),persisted=JSON.parse((await save()).entry);
  await page.evaluate(()=>window.deny=false);
  const recovery=await frame.evaluate(()=>window.saveEntry({revision:3}));
  return {before,failure,after,persisted,recovery,final:JSON.parse((await save()).entry),problems};
});
console.log(JSON.stringify(result));
