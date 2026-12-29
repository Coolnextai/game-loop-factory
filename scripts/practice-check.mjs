// The public whitebox controls, with a temporary profile. No game state is injected.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright');
const [base,out,mode='demo']=process.argv.slice(2);
const url=new URL(base);
assert.ok(['127.0.0.1','localhost'].includes(url.hostname) && out);
const touch=mode==='touch' || mode==='narrow';
const trace=url.searchParams.get('trace')==='cues';
const shots=[],errors=[];
await fs.mkdir(out,{recursive:true});
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:touch?{width:390,height:844}:{width:1060,height:660},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?1:.83});
p.setDefaultTimeout(120000);
p.on('pageerror',e=>{errors.push(e.message);console.log('error',e.message.slice(0,150));});
const shot=async name=>{
  await p.screenshot({path:path.join(out,name+'.jpg'),quality:91});
  const status=await p.evaluate(()=>{
    const a=window.__act,m=id=>a?.mods.find(u=>u.id===id);
    return {label:document.querySelector('.instruction strong')?.textContent,level:a?.levelName,steps:a?.steps,mode:a?.modes.now.id,
      units:m('pets')?.readout().roster.map(u=>[u.post,u.hits]),towers:m('line')?.placements().map(t=>t.def.id),
      held:m('field')?.held?.id,pools:m('field')?.readout().pools.map(q=>q.kind),wave:m('waves')?.readout().wave};
  });
  console.log(name,JSON.stringify(status));shots.push({name,...status});return status;
};
const steps=async(n=7)=>p.waitForFunction(k=>__act.steps>=k,await p.evaluate(()=>__act.steps)+n);
const tap=async(name,where='.practice')=>{
  const o=p.locator(where+' button:visible').filter({hasText:name}).first();
  if(touch)await o.tap();else await o.click();
};
const visit=async opts=>{
  url.search=new URLSearchParams(opts);
  if(trace)url.searchParams.set('trace','cues');
  await p.goto(url.href);
  await loaded(opts.level);
};
const loaded=level=>p.waitForFunction(level=>{
  const failure=document.querySelector('#boot.err');
  if(failure)throw Error(failure.textContent);
  return window.__act?.levelName===level && __act.steps>4 && !document.querySelector('#curtain.on');
},level,{timeout:100000});
try{
  const start=mode==='entry' ? url.searchParams.get('level') || 'gym' : 'gym';
  await visit({level:start});
  await shot(mode==='entry'?'start':'gym');
  if(mode==='entry'){
    // Exercise both real navigation paths, stopping at the first playable frame.
    await tap('看联合演示');
    await loaded('yard');
    await shot('demo-entry');
    await visit({level:start});
    await tap('分项练习');
    await tap('双栏存取');
    await loaded('yard');
    await shot('lesson-entry');
  }else if(mode==='demo' || mode==='narrow'){
    await tap('看联合演示');
    await loaded('yard');
    for(const [name,word] of [['pet','派驻近石哨'],['stone','走到北路'],['wall','补一座重弩'],['stock','备好卷轴'],['ice','水洼遇冷'],['joined','接长冰面'],['melt','火融冰'],['thunder','水面导雷'],['fire','点燃油箱'],['attack','守住第一波'],['pause','第一波已守住']]){
      await p.waitForFunction(word=>document.querySelector('.practice strong')?.textContent.includes(word),word);
      if(name==='attack'){
        await steps(154);await shot('around');await steps(103);await shot('contact');await steps(74);
      }else await steps(name==='thunder'?4:19);
      const q=await shot(name);
      if(name==='stock')assert.deepEqual(await p.evaluate(()=>['water','fire','thunder'].map(k=>__act.world.bag.count(k+'-scroll'))),[2,2,1]);
      if(name==='joined')assert.deepEqual(q.pools,['ice','ice']);
      if(name==='melt')assert.deepEqual(q.pools,['water','water']);
      if(name==='pause')assert.ok(q.units[0][1]>0 && q.towers.length===3);
    }
    if(trace){
      const feedback=await p.evaluate(()=>window.__act.cues);
      await fs.writeFile(path.join(out,'signals.json'),JSON.stringify(feedback)+'\n');
      for(const fx of ['footprint','reaction','cast','bind','tracer','flare'])
        assert.ok(feedback.rendered.some(q=>q.fx===fx),fx);
      assert.ok(feedback.events.some(q=>q.key==='react' && q.subject==='thunder' && q.via));
    }
    await tap('AI 守卫','.modebar');
    await p.waitForFunction(()=>__act.modes.assist);
    await tap('下一波','.modebar');
    await p.waitForFunction(()=>__act.mods.find(m=>m.id==='waves').held,null,{timeout:120000});
    assert.match((await shot('final')).label,/守住了.*2 波/);
    assert.match(await p.locator('.instruction p').textContent(),/2 座弩塔击中过敌人/);
  }else{
    await tap('分项练习');
    await p.locator('dialog[open]').waitFor();
    await shot('menu');
    await tap('双栏存取');
    await loaded('yard');await steps();
    await shot('chest');
    const use=p.getByRole('button',{name:/打开.*训练补给箱/});
    assert.equal(await use.innerText(),'打开');
    await use.tap();
    await p.locator('.panel.exchange:visible').waitFor();
    await shot('exchange');
    await tap('拿取 1 个','.panel.exchange');
    await p.locator('.panel.exchange .detail').filter({hasText:'强化晶石'}).first().waitFor();
    await shot('takenOre');
    const stacks=p.locator('.panel.exchange button.cell').filter({hasText:'强化晶石'});
    assert.equal(await stacks.count(),2);
    await stacks.last().tap();
    await tap('存入','.panel.exchange .acts');
    assert.match(await stacks.first().innerText(),/×5/);
    assert.match(await stacks.last().innerText(),/已寄存/);
    await shot('stored');
    await p.locator('.panel .x').tap();await steps();
    await use.tap();
    await stacks.last().filter({hasText:'已寄存'}).tap();
    await tap('拿取','.panel.exchange .acts');
    await shot('reopened');
    assert.doesNotMatch(await stacks.last().innerText(),/已寄存/);
    await p.locator('.panel .x').tap();await steps();
    await tap('训练目录');
    await tap('观看联合演示');
    await p.waitForURL(/demo=1/);await loaded('yard');
    await p.waitForFunction(()=>!!__act.mods.find(m=>m.id==='field').held);
    await tap('我来操作');await steps();
    assert.equal((await shot('taken')).held,'slab');
    assert.ok(await p.evaluate(()=>{
      const status=document.querySelector('.hud.z.status');
      const bottom=status.getBoundingClientRect().top+status.scrollHeight;
      return document.querySelector('.practice .instruction').getBoundingClientRect().top>=bottom;
    }),'窄屏接手提示不能遮住状态行');
    await tap('提示');
    await p.locator('.instruction p:visible').waitFor();
    await tap('收起');
    await p.locator('button.touch-btn.talk').filter({hasText:'放下'}).tap();await steps();
    assert.equal((await shot('release')).held,undefined);
    await tap('训练目录');
    await tap('转向与搬移');
    await p.waitForURL(/view=wall/);await loaded('yard');await steps(10);
    assert.equal((await shot('above')).mode,'top');
    const xy=await p.evaluate(()=>__act.view.project([0,0,10]));
    await p.touchscreen.tap(...xy);
    await p.locator('.choice.deploy:visible [data-order="turn"]').tap({timeout:18000});
    await shot('rotate');
    await p.locator('.choice.deploy [data-i][aria-label*="拒马 "]').tap();
    await steps();
    assert.deepEqual((await shot('placed')).towers,['palisade']);
  }
  assert.deepEqual(errors,[]);
}catch(e){
  await shot('stopped').catch(()=>{});
  console.log((await p.locator('body').innerText()).slice(-380));throw e;
}finally{
  await fs.writeFile(path.join(out,'result.json'),JSON.stringify({mode,shots,errors},null,2)+'\n');
  await b.close();
}
