// node scripts/twilight-calendar.mjs http://127.0.0.1:3000/act/ ./screens [phone]
// Play the shipped level through its controls. Trace only supplies observations and projection.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {walkTo} from './walk-to.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const [base,out,mode='desk']=process.argv.slice(2);
const url=new URL(base);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && out && ['desk','phone'].includes(mode));
url.searchParams.set('level','twilight');
url.searchParams.set('trace','cues');
url.searchParams.set('detail','low');
const touch=mode==='phone';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1140,height:710},
  hasTouch:touch,isMobile:touch,deviceScaleFactor:.85});
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
p.setDefaultTimeout(90000);
const tap=o=>touch?o.tap():o.click();
const pick=(n,sel='.hud.choice')=>tap(p.locator(sel+' button:visible:enabled').filter({hasText:n}).first());
const bar=n=>pick(n,'.modebar');
const step=async n=>p.waitForFunction(k=>__act.steps>k,await p.evaluate(()=>__act.steps)+n);
const shot=name=>p.screenshot({path:path.join(out,name+'.jpg'),quality:93});
const status=()=>p.evaluate(()=>{
  const a=__act,m=id=>a.mods.find(m=>m.id===id),w=m('waves');
  return {gold:a.world.state.wallet.gold,hour:w.hour,wave:w.readout().wave,missed:w.spectating,
    built:m('line').placements().map(t=>t.base?.id)};
});
try{
  await p.goto(url.href);
  await p.waitForFunction(()=>window.__act?.steps>15 && !document.querySelector('#curtain.on'));
  const start=await status();
  assert.equal(start.hour,'day');assert.deepEqual(start.built,[]);
  await shot('home');
  await bar('俯视');await step(12);await shot('field');
  const [x,y]=await p.evaluate(()=>__act.view.project([5.5,__act.level.groundAt(5.5,2.5),2.5]));
  if(touch)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
  const list=p.locator('.choice.deploy:visible');
  await list.waitFor();await shot('panel');
  await tap(list.locator('[data-i][aria-label^="行军床 "]').first());
  await step(8);await shot('bed');
  const camp=await status();
  assert.deepEqual(camp.built,['bed']);assert.equal(camp.gold,start.gold-8);
  await bar('回到主角');await step(10);await shot('near');
  const [bx,bz]=await p.evaluate(()=>{const {at}=__act.mods.find(m=>m.id==='line').placements()[0];return [at[0],at[2]];});
  await walkTo(p,touch,bx+1.2,bz);await step(6);
  if(touch)await tap(p.locator('.touch-btn.use:visible,.touch-btn.talk:visible').first());
  else await p.keyboard.press('f',{delay:54});
  await p.getByText('睡足了').first().waitFor({timeout:9000});await shot('sleep');
  assert.equal((await status()).hour,'day');assert.equal(await p.locator('.service:visible').count(),0);
  // The bed takes no time. The rest of the day is sat through: crouched, then the same button. Dusk stops it once.
  await walkTo(p,touch,3,9);
  const calm=()=>p.evaluate(()=>__act.mods.find(m=>m.id==='calm').active);
  for(let n=0;n<4 && (await status()).hour!=='night';n++){
    if(touch)await tap(p.locator('.touch-btn.crouch'));else await p.keyboard.press('c',{delay:90});
    await step(6);
    if(touch)await tap(p.locator('.touch-btn.talk:visible'));else await p.keyboard.press('f',{delay:54});
    await step(4);if(!n){assert.ok(await calm());await shot('calm');}
    await p.waitForFunction(()=>!__act.mods.find(m=>m.id==='calm').active);
  }
  await step(25);await shot('night');
  const night=await status();
  assert.equal(night.hour,'night');assert.equal(night.wave,1);assert.ok(!night.missed);
  assert.deepEqual(errors,[]);
  console.log(mode,'空地建床、睡一觉不花时间、冥想到日落并自动迎敌通过');
} catch(e) {
  await shot('error').catch(()=>{});
  throw e;
} finally {await browser.close();}
