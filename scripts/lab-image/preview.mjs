// Runs only inside the disposable workbox. Never rebuild between the check
// and the export: the author may continue editing immediately afterwards.
import {bundle} from './build.mjs';
import {testPack} from './playtest.mjs';

export async function preview(check){
  const {pack}=await bundle();
  const result=await testPack(pack,async ctx=>{
    let input=false;
    const {page,frame,reload}=ctx;
    const listen=()=>frame().evaluateHandle(()=>{
      let seen=false;
      for(const type of ['pointerdown','keydown','wheel','touchstart']){
        addEventListener(type,e=>{if(e.isTrusted)seen=true},{capture:true});
      }
      return ()=>seen;
    });
    let events=await listen();
    const read=async()=>{input||=await events.evaluate(seen=>seen());};
    const ok=await check({...ctx,reload:async()=>{
      await read();
      await reload();
      events=await listen();
    }});
    await read();
    await page.waitForTimeout(200);
    return {input,ok};
  });
  if(!result.input)throw Error('未收到游戏内的键盘、鼠标或触摸操作');
  if(result.ok!==true)throw Error('本次改动的操作结果没有通过，请检查操作和返回值');
  process.stdout.write(JSON.stringify(pack));
}
