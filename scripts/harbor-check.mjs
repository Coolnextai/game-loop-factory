// Use the exact standalone page, including on file://. Read saved games
// for measurements only. Never set state, inject items or change the clock.
// node scripts/harbor-check.mjs page.html output [desktop|portrait|landscape|small|--collect]
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';

import { gaps } from './harbor-review.mjs';
import { recordRuns } from './harbor-audit.mjs';
import { islePage } from './isle-build.mjs';

const [, , file, out, ...selection]=process.argv;
if(!file||!out)throw Error('请提供风栖岛页面和截图目录');
const url=pathToFileURL(path.resolve(file)).href;
const version=(await fs.readFile(file,'utf8')).match(/data-version="([a-f0-9]+)"/)?.[1];
assert.ok(version);
const samples={desktop:[1280,768],portrait:[390,844],landscape:[844,390],small:[320,568]};
const slot='glf:isle:1:harbor';
const record=id=>path.join(out,'harbor-'+id+'.json');
const write=(name,value)=>fs.writeFile(name,JSON.stringify(value,null,2)+'\n');
await fs.mkdir(out,{recursive:true});
if(selection.includes('--collect')){
  const results={};
  for(const id of Object.keys(samples)){
    const row=JSON.parse(await fs.readFile(record(id),'utf8'));
    assert.ok(row.completed&&row.version===version,id);
    results[id]=row;
  }
  assert.equal((await islePage()).version,version,'the executable must come from this source tree');
  const runs=recordRuns();
  assert.deepEqual(gaps(runs,results),[],'还有未验证的选择');
  const header={work:'风栖岛·灯港守夜',version};
  await write(path.join(out,'harbor-runs.json'),{...header,...runs});
  await write(path.join(out,'harbor.json'),{...header,browser:'Chromium',results});
  console.log('已合并',version,Object.keys(results));
}else{
  const {chromium}=await import('playwright').catch(()=>
    createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(),'playwright')));
  const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    for(const id of selection.length?selection:Object.keys(samples))await check(browser,id);
  }finally{await browser.close();}
}

async function check(browser,id){
  const [width,height]=samples[id],touch=id!=='desktop';
  const page=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1});
  page.setDefaultTimeout(24000);
  const report={version,width,height,input:touch?'touch':'keyboard + mouse',screens:[]};
  const errors=new Set();
  page.on('pageerror',e=>errors.add(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.add(m.text().slice(0,240));});
  page.on('request',req=>{if(/^https?:/.test(req.url()))errors.add('external resource');});
  const key=s=>page.keyboard.press(s);
  const cmd=s=>page.locator('[data-do="'+s+'"]:visible').first();
  const words=()=>page.locator('#menu').innerText();
  const save=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),slot);
  const count=(s,item)=>s.bag.find(r=>r.item===item)?.n||0;
  const panel=(type,timeout=24000)=>page.waitForSelector('body[data-page="'+type+'"]',{timeout});
  const loaded=async()=>{
    await page.locator('#loading').waitFor({state:'hidden'});
    assert.equal(await page.locator('html').getAttribute('data-version'),version);
  };
  const visible=async code=>{
    const btn=cmd(code);
    await btn.waitFor();
    const ok=await btn.evaluate(el=>{
      const r=el.getBoundingClientRect();
      const mid=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return r.x>=-1&&r.right<=innerWidth+1&&r.y>=-1&&r.bottom<=innerHeight+1&&mid?.closest('button')===el;
    });
    assert.ok(ok,code+' obscured or outside the initial viewport');
  };
  const click=async code=>{
    const button=cmd(code);
    if(touch)await button.tap();else await button.click();
  };
  const snap=async name=>{
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    assert.ok(overflow<2,name+' overflows horizontally');
    await page.screenshot({path:path.join(out,id+'-'+name+'.png')});
    assert.deepEqual([...errors],[]);
    report.screens.push(name);
    console.log(id,name);
  };
  const menu=async type=>{
    if(touch)await click('panel:'+type);
    else await key(({map:'m',party:'p',bag:'b',settings:'Escape'})[type]);
    await panel(type);
  };
  const back=async(type='play')=>{
    if(touch)await click('back');else await key('Escape');
    await panel(type);
  };
  // A quest item used to inherit a HUD card's minimum width. The page
  // itself fit, but adjacent inventory cells shrank to two pixels.
  const packGrid=async()=>{
    const cells=await page.locator('.itemGrid').evaluate(grid=>{
      const bounds=grid.getBoundingClientRect();
      const slots=[...grid.children],rects=slots.map(el=>el.getBoundingClientRect());
      const widths=rects.map(r=>Math.round(r.width));
      let seen=0,covered=0;
      for(const [i,el] of slots.entries()){
        const r=rects[i];
        if(!el.matches('button')||r.top<bounds.top||r.bottom>bounds.bottom)continue;
        seen++;
        const at=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        if(at?.closest('button')!==el)covered++;
      }
      return {count:slots.length,wick:!!grid.querySelector('[data-do="select:wick"]'),
        min:Math.min(...widths),max:Math.max(...widths),square:rects.every(r=>Math.abs(r.width-r.height)<1),
        spill:grid.scrollWidth-grid.clientWidth,seen,covered};
    });
    assert.ok(cells.count===24&&cells.wick&&cells.square&&cells.min>=32&&cells.max-cells.min<=1&&
      cells.spill<=1&&cells.seen>=2&&!cells.covered,JSON.stringify(cells));
    return cells;
  };
  const prompt=id=>cmd('act:'+id).waitFor({timeout:55000});
  const interact=async(id,type)=>{
    await prompt(id);
    if(touch)await click('act:'+id);else await key('f');
    if(type)await panel(type);
  };
  const mapTo=async id=>{
    await menu('map');
    await click('mark:'+id);
    await click('go:'+id);
    await panel('play');
    await prompt(id);
  };
  const site=async(id,type)=>{
    await mapTo(id);
    await interact(id,type);
  };
  const light=async(label,attack)=>{
    await visible('light');await click('light');await panel('play');
    if(attack)await page.keyboard.down('j');
    try{
      await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))?.night?.t>=8,slot,{timeout:75000});
      const w=(await save()).night;
      assert.ok(w.total>=13&&w.wave>=1);
      await snap(label+'-battle');
      await panel('end',230000);await snap(label+'-dawn');
    }finally{if(attack)await page.keyboard.up('j');}
    const s=await save(),r=s.last;
    assert.equal(s.days,r.day+1);
    return {won:r.held,day:r.day,seconds:r.secs,health:r.health,max:r.max,shots:r.towerHits,
      stones:r.stones,orders:r.posts.map(p=>p.order),ship:s.port.supply,earned:r.gold};
  };
  const make=async side=>{
    await panel('workshop');
    await click('make:kit');
    assert.equal(count(await save(),'kit'),1);
    await visible('go:'+side);await snap('ready-'+side);
    await click('go:'+side);
    await interact(side,'post');
    await click('tower:'+side);await panel('play');
    assert.equal((await save()).bolts[side],1);
  };
  const testRoll=async()=>{
    // Capture the transient pose at the next displayed frame by opening
    // the menu through its normal key, before any cross-process delay.
    const h=await page.evaluate(k=>new Promise(resolve=>{
      const press=code=>{for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{code}));};
      press('KeyR');
      requestAnimationFrame(()=>{press('Escape');resolve(JSON.parse(localStorage.getItem(k)).hero);});
    }),slot);
    assert.ok(h.roll>0&&h.stamina<100);report.rolled=true;
    await panel('settings');await back();await snap('roll');
    await page.waitForFunction(()=>document.querySelector('.heroHp .stamina i')?.style.width==='100%');
  };
  try{
    await page.goto(id==='small'?url+'#harbor':url);
    await loaded();
    if(id!=='small'){
      await panel('home');await visible('play:harbor');await snap('home');
      assert.match(await words(),/动作塔防/);
      await click('play:harbor');
    }
    await panel('brief');
    await snap('brief');
    for(const label of ['塔防','白鹭号','守住雾灯','西口','投石兽','打造弩机','雾狼'])assert.ok((await words()).includes(label),label);
    for(const choice of ['begin:buy','begin:mine'])await visible(choice);
    report.opening=true;

    if(id==='desktop'){
      await click('begin:buy');
      await prompt('vendor');await snap('vendor');await interact('vendor','vendor');
      await click('buy:ore');
      report.paid=(await save()).wallet.gold;assert.equal(report.paid,2);
      await click('go:bench');await interact('bench','workshop');
      await snap('forge');
      await make('west');await snap('built');
      await key('g');await interact('camp','camp');await snap('plan');
      report.first=await light('first',true);
      assert.ok(report.first.won&&report.first.shots.west>0);
      const atDawn=await save();
      await page.reload();await loaded();await panel('end');
      const restored=await save();
      assert.deepEqual(restored.last,atDawn.last);assert.deepEqual(restored.wallet,atDawn.wallet);
      report.dawnReloaded=true;
      await click('inspect:medal');await panel('bag');
      report.grid=await packGrid();await snap('equipment');
      await click('wear:medal');await back('end');await click('newday');await panel('play');
      await snap('town');await testRoll();
      await site('vendor','vendor');
      assert.equal((await save()).equip.charm,'medal');
      const supply=await words();assert.match(supply,/白鹭号/);assert.match(supply,/余 4/);
      await snap('restock');
      await click('buy:ore');await click('buy:ore');
      const second=await save();assert.equal(second.wallet.gold,0);
      report.stockLeft=second.port.stock.vendor.left.ore;
      await click('go:bench');await interact('bench','workshop');await make('east');
      await menu('party');await click('order:pup:east');await panel('play');
      await site('camp','camp');await snap('both');
      report.second=await light('second',true);
      assert.ok(report.second.won&&report.second.shots.east>0&&report.second.orders.includes('east'));
      assert.match(await words(),/三级弩台/);
      assert.match(await words(),/归燕号/);
      await click('newday');await panel('play');await key('q');
      await site('vendor','vendor');
      await click('buy:wood');await click('buy:wood');
      await click('shelf:sell');await click('sell:berry');
      await click('shelf:buy');await click('buy:ore');
      assert.equal((await save()).wallet.gold,0);
      await click('go:locker');await interact('locker','warehouse');
      assert.equal((await save()).store.ore,1);
      await click('take:ore');await back();
      await site('west','post');await snap('upgrade');
      await click('tower:west');await panel('play');
      report.level=(await save()).bolts.west;
      assert.equal(report.level,2);
      await site('camp','camp');
      report.third=await light('third',true);
      assert.ok(report.third.won&&report.third.shots.west>0&&report.third.shots.east>0);
      assert.match(await words(),/三船归港/);
      assert.equal((await save()).store.star,1);
      await click('newday');await menu('map');await snap('history');
      assert.match(await words(),/第 3 夜 · 归燕号靠港/);
      report.returned=true;
    }
    if(id==='portrait'){
      await click('begin:free');await panel('play');await snap('village');
      await menu('bag');report.grid=await packGrid();
      await click('select:ore');await snap('ore');await back();
      await menu('map');await snap('map');
      await click('mark:vendor');await click('go:vendor');
      await interact('vendor','vendor');await snap('buy');
      await click('buy:ore');await click('shelf:sell');await snap('sell');
      await click('sell:berry');const paid=await save();
      assert.equal(paid.wallet.gold,3);assert.equal(count(paid,'berry'),2);
      report.traded=true;
      await back();await site('locker','warehouse');await click('depositAll');
      const stored=await save();assert.equal(stored.store.ore,2);assert.equal(count(stored,'ore'),0);
      await snap('chest');
      await click('take:wood');await click('deposit:wood');
      await click('go:bench');await interact('bench','workshop');
      await snap('forge');await make('west');
      const made=await save();assert.equal(made.store.ore,0);assert.equal(made.store.wood,1);
      report.forgedFromStorage=true;
      await site('cook','cook');await snap('order');
      await click('go:fish0');await interact('fish0');
      await site('cook','cook');await click('deliver');await snap('fed');
      assert.equal((await save()).wallet.gold,8);
      await click('go:camp');await interact('camp','camp');
      report.first=await light('first',false);
      assert.ok(report.first.won&&report.first.max===146);
      await click('newday');await site('locker','warehouse');
      report.soup=(await save()).store.soup;assert.equal(report.soup,1);
      await snap('cargo');
    }
    if(id==='landscape'){
      await click('begin:mine');
      await prompt('ore7');await snap('mine');await interact('ore7');
      await page.waitForFunction(k=>{
        const s=JSON.parse(localStorage.getItem(k));return s.hero.hp<100||s.pets[0].hp<66||s.port.hunt>0;
      },slot,{timeout:35000});
      const danger=await save();
      assert.ok(count(danger,'ore')>=3);
      report.wild={hero:danger.hero.hp,pet:danger.pets[0].hp,hunts:danger.port.hunt,ore:count(danger,'ore')};
      await visible('attack');await click('attack');
      // The pick must be lowered first. Observe a real swing in the
      // browser's own autosave before opening the pack (which cancels taps).
      await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).hero.pose==='swing',slot,{timeout:18000});
      await snap('wolf');
      await menu('bag');
      assert.equal((await save()).hero.pose,'swing','single touch reaches the player');
      report.attacked=true;report.grid=await packGrid();
      await click('select:ore');await snap('item');
      await click('go:bench');await interact('bench','workshop');
      await make('west');await snap('tower');
      await site('pilot','pilot');await snap('pilot');
      await click('light');await panel('play');await menu('settings');await click('quit');
      await panel('quit');await click('retreat');await panel('end');
      await snap('withdrawn');const lost=await save();
      assert.equal(lost.port.supply,'late');assert.equal(lost.bolts.west,1);
      report.kept=lost.bolts.west;
    }
    if(id==='small'){
      await click('begin:free');await panel('play');await snap('start');
      await menu('bag');report.grid=await packGrid();await snap('bag');
      // Select a lower row, switch filters and verify that the only
      // matching item is visible before the browser can scroll to it.
      await click('select:wick');await click('filter:quest');
      await visible('select:wick');await click('select:wick');
      await visible('go:camp');await snap('wick');
      await click('filter:all');
      await page.setViewportSize({width:height,height:width});
      report.rotated=await packGrid();
      await click('select:ore');await visible('go:bench');await snap('rotated');
      await click('panel:party');await panel('party');await snap('rotated-party');
      await click('panel:map');await panel('map');await snap('rotated-map');
      await page.setViewportSize({width,height});await back();
      await site('camp','camp');await snap('empty');
      report.loss=await light('loss',false);
      assert.ok(!report.loss.won&&report.loss.stones>0);
      await click('newday');await site('vendor','vendor');
      await snap('shortage');
      assert.equal(await cmd('buy:ore').count(),0);assert.match(await words(),/断货/);
      report.shortage=true;
      await back();await menu('settings');await click('home');
      await panel('home');await click('reset:harbor');await panel('reset');
      await click('cancel');await panel('home');
      assert.equal((await save()).days,2);
      await click('reset:harbor');await click('erase:harbor');
      await panel('brief');assert.equal((await save()).days,1);report.restarted=true;
      await page.setViewportSize({width:height,height:width});
      await visible('begin:buy');await visible('begin:mine');await snap('wide-brief');
    }
    assert.deepEqual([...errors],[]);
    await write(record(id),{...report,completed:true});
  }catch(e){
    await page.screenshot({path:path.join(out,id+'-failed.png')}).catch(()=>{});
    console.error(id,[...errors],(await page.locator('body').innerText()).slice(0,360));
    throw e;
  }finally{await page.close();}
}
