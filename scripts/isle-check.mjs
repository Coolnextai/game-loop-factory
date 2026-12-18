// End to end, using the same self-contained page that a player downloads.
// node scripts/isle-check.mjs path/to/isle.html path/to/screens [mill|trail|watch|portrait|small|motion|taming|--collect]
// Each run starts with fresh browser storage. No writes to the game's data,
// injected destinations, time overrides or direct calls into the simulation.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

const [, , file, out, ...requested]=process.argv;
if(!file||!out)throw Error('请提供风栖岛页面和截图目录');
const locations={
  mill:[1280,768,false],trail:[1180,704,false],watch:[844,390,true],
  portrait:[390,844,true],small:[320,568,true],motion:[1024,640,false],taming:[390,844,true],
};
const version=(await fs.readFile(file,'utf8')).match(/data-version="([a-f0-9]+)"/)?.[1];
assert.ok(version);
await fs.mkdir(out,{recursive:true});
const resultFile=id=>path.join(out,id+'.json');
const write=async(file,obj)=>fs.writeFile(file,JSON.stringify(obj,null,2)+'\n');
if(requested.includes('--collect')){
  const results={};
  for(const id of Object.keys(locations)){
    results[id]=JSON.parse(await fs.readFile(resultFile(id),'utf8'));
    assert.equal(results[id].version,version,id);
    assert.equal(results[id].completed,true,id);
  }
  await write(path.join(out,'isle.json'),{work:'风栖岛三趟',version,browser:'Chromium',results});
  console.log(version,Object.keys(results).length+' 组记录属于同一版。');
}else{
  const {chromium}=await import('playwright').catch(()=>
    createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(),'playwright')));
  const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    for(const id of requested.length?requested:Object.keys(locations)){
      assert.ok(locations[id],id);
      await run(browser,id);
    }
  }finally{await browser.close();}
}

async function run(browser,id){
  const [width,height,touch]=locations[id];
  const data={version,width,height,input:touch?'touch':'keyboard + mouse'};
  const page=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1});
  const destination=pathToFileURL(path.resolve(file)).href;
  page.setDefaultTimeout(14000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350));});
  page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('external resource');});
  const press=key=>page.keyboard.press(key);
  const cmd=s=>page.locator('[data-do="'+s+'"]:visible').first();
  const tap=async b=>{await (touch?b.tap():b.click());};
  const click=s=>tap(cmd(s));
  const panel=async name=>page.waitForSelector('body[data-page="'+name+'"]');
  const save=async trip=>page.evaluate(k=>JSON.parse(localStorage.getItem('glf:isle:1:'+(k||document.body.dataset.trip))),trip);
  const wait=async(fn,arg,timeout=65000)=>page.waitForFunction(fn,arg,{timeout});
  const snap=async name=>{
    await page.screenshot({path:path.join(out,id+'-'+name+'.png')});
    console.log(id,name);
  };
  const open=async()=>{
    await page.locator('#loading').waitFor({state:'hidden'});
    assert.equal(await page.locator('html').getAttribute('data-version'),version);
  };
  const go=async kind=>{
    if(touch)await tap(page.locator('#goalBtns [data-do="walk"]'));
    else await press('g');
    await wait(name=>document.querySelector('#interact .use')?.dataset.do?.startsWith('act:'+name),kind);
  };
  const interact=async()=>touch?tap(page.locator('#interact .use')):press('f');
  const back=()=>touch?click('back'):press('Escape');
  const menu=async name=>{
    if(touch)await click('panel:'+name);
    else await press(({bag:'b',party:'p',map:'m',settings:'Escape'})[name]);
    await panel(name);
  };
  const visible=async code=>{
    const rect=await cmd(code).boundingBox();
    assert.ok(rect&&rect.x>=0&&rect.y>=0&&rect.x+rect.width<=width+1&&rect.y+rect.height<=height+1,code+' outside viewport');
    const center=await cmd(code).evaluate(el=>{
      const r=el.getBoundingClientRect();
      return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===el;
    });
    assert.ok(center,code+' obscured');
  };
  const drag=async(x,y,dx,dy,finish)=>{
    const cdp=await page.context().newCDPSession(page);
    const point=async(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    try{
      await point('touchStart',[{x,y}]);
      // A held stick should reach its intended pressure in a single move.
      // Five driver round trips on a slow device can add several metres.
      const steps=finish?1:5;
      for(let i=1;i<=steps;i++)await point('touchMove',[{x:x+dx*i/steps,y:y+dy*i/steps}]);
      if(finish)await finish();
      await point('touchEnd',[]);
    }finally{await cdp.detach();}
  };
  const pad=async(dx,dy,finish)=>{
    const r=await page.locator('#pad').boundingBox();
    await drag(r.x+r.width/2,r.y+r.height/2,dx*r.width,dy*r.width,finish);
  };
  // Measure time across rendered frames. The game drops excess simulation
  // time after a slow frame. Periodic autosaves are too coarse for steering.
  const walkBriefly=()=>page.evaluate(()=>new Promise(resolve=>{
    let prev,time=0;
    function pace(ts){
      if(prev)time+=Math.min(ts-prev,124);
      if(time>=645)resolve();
      else {prev=ts;requestAnimationFrame(pace);}
    }
    requestAnimationFrame(pace);
  }));
  try{
    await page.goto(destination+(touch?'':'#'+(id==='motion'?'mill':id)));
    await open();
    if(touch){
      await panel('home');
      if(id!=='watch')await snap('home');
      await click('play:'+(id==='watch'?'watch':id==='taming'?'trail':'mill'));
    }
    await panel('play');await snap('start');
    if(id==='motion'){
      const first=await save();
      // Pause after the first rendered frame, via the same menu key. The
      // transient pose is captured in the pause save, even on slower hosts.
      const pauseDuring=async key=>{
        const state=await page.evaluate(key=>new Promise(resolve=>{
          const keypress=code=>{
            for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{code}));
          };
          keypress(key);
          requestAnimationFrame(()=>{
            keypress('Escape');
            resolve(JSON.parse(localStorage.getItem('glf:isle:1:mill')).hero);
          });
        }),key);
        await panel('settings');await back();await panel('play');
        return state;
      };
      const roll=await pauseDuring('KeyR');
      assert.ok(roll.roll>0&&roll.stamina<first.hero.stamina);
      data.rolled=true;await snap('roll');
      await wait(()=>document.querySelector('.heroHp .stamina i')?.style.width==='100%');
      const air=await pauseDuring('Space');
      assert.ok(air.air>0&&air.vy>0&&air.stamina<first.hero.stamina);
      data.jumped=true;await snap('jump');
      await wait(()=>document.querySelector('.heroHp .stamina i')?.style.width==='100%');
      await press('c');await wait(()=>document.querySelector('.heroHp b').innerText.includes('潜行'));
      await press('c');
      await press('g');
      await wait(()=>document.querySelector('[data-do="stop"]'));
      await page.keyboard.down('a');await page.keyboard.down('Shift');
      await wait(()=>document.querySelector('.heroHp b').innerText.includes('奔跑'));
      await walkBriefly();
      await page.keyboard.up('a');await page.keyboard.up('Shift');
      await wait(()=>document.querySelector('[data-do="walk"]'));
      await page.mouse.move(690,285);await page.mouse.down();
      await page.mouse.move(420,257,{steps:5});await page.mouse.up();
      await menu('settings');const moved=await save();
      assert.ok(Math.abs(first.camera.yaw-moved.camera.yaw)>.45);
      assert.ok(Math.hypot(first.hero.x-moved.hero.x,first.hero.z-moved.hero.z)>2);
      data.manual=true;
      const paused=moved.time;
      await snap('pause');assert.equal((await save()).time,paused);
      await back();
      await page.reload();await open();await panel('play');await snap('restore');
      const resumed=await save();
      assert.equal(moved.camera.zoom,resumed.camera.zoom);
      assert.ok(Math.abs(moved.camera.yaw-resumed.camera.yaw)<.01);
      data.facingRestored=true;
    }
    if(id==='mill'){
      await menu('bag');await snap('bag');
      assert.equal(await page.locator('[data-actor="hero"]').getAttribute('data-wear'),'');
      await click('select:pick');
      await snap('preview');
      assert.equal((await save()).equip.weapon,'blade','preview must not equip');
      await press('e');data.hand=(await save()).equip.weapon;
      assert.equal(data.hand,'pick');
      await menu('party');await snap('team');
      await menu('map');await snap('map');
      await click('mark:bridge');await click('pin:bridge');await panel('play');
      assert.equal((await save()).waypoint,'bridge');
      await menu('map');
      const chart=await page.locator('[data-chart]').boundingBox();
      await page.mouse.click(chart.x+chart.width*.42,chart.y+chart.height*.36);
      await click('pin:point');await panel('play');
      const marked=await save();
      assert.ok(Math.abs(marked.waypoint.x+12.8)<.6&&Math.abs(marked.waypoint.z+22.4)<.6);
      await page.reload();await open();await panel('play');
      const read=await save();
      assert.equal(read.hero.z,21);assert.deepEqual(read.waypoint,marked.waypoint);
      data.markRestored=true;
      await menu('map');await click('clear');await back();
      await go('wood');await snap('wood');
      const initial=await save();
      assert.ok(Math.hypot(initial.hero.x,initial.hero.z-21)>5,'joystick zero must not stop assisted walking');
      await press('Tab');
      await wait(()=>document.querySelector('#interact .use')&&!document.querySelector('#interact .use').dataset.do.includes('wood'));
      await press('Tab');await wait(()=>document.querySelector('#interact .use')?.dataset.do.includes('wood'));
      data.switchedTarget=true;
      await interact();await go('wood');await interact();
      await wait(()=>document.getElementById('objective').textContent.includes('4/4'));
      await wait(()=>document.querySelector('.petHp').innerText.includes('在身边'));
      await menu('party');
      await click('order:pup:courier');await panel('play');
      data.cargo=(await save()).pets[0].carried.wood;
      assert.equal(data.cargo,4);
      await page.reload();await open();await panel('play');
      await wait(()=>JSON.parse(localStorage.getItem('glf:isle:1:mill')).store.wood===4);
      await go('ore');await snap('ore');await interact();await go('ore');await interact();
      await go('camp');await interact();await panel('camp');await snap('camp');
      await click('make:mill');await panel('end');await snap('result');
      await click('inspect:sail');await click('wear:sail');await back();
      await panel('end');await click('continue:trail');
      await page.reload();await open();await panel('play');
      const end=await save();
      data.sail=end.equip.body;data.deliveries=end.pets[0].runs;
      assert.equal(data.sail,'sail');assert.equal(data.deliveries,1);
      assert.equal(end.activeTrip,'trail');assert.equal(end.id,'mill');
      assert.equal(end.store.wood,0);assert.ok(end.built.mill);
      await snap('again');
    }

    // Do the same journey once as a fresh save and once in the previous
    // outfit, with the windmill still running. Never edit browser storage.
    if(id==='trail'||id==='taming'||id==='mill'){
      await go('track');await snap('track');await interact();await go('track');await interact();
      await go('hart');await snap('deer');
      if(id!=='mill'){
        await interact();await panel('observe');await snap('observe');
      }else{
        await menu('bag');await click('select:berry');await snap('bait-bag');
      }
      await click('offer:hart');
      const retreat=()=>wait(()=>/等它靠近|正在吃/.test(document.querySelector('#tame').innerText),null,16000);
      if(touch){
        await visible('abandon');
        await pad(0,.49,retreat);
      }else{
        await page.keyboard.down('s');await retreat();await page.keyboard.up('s');
      }
      await snap('offering');
      await wait(()=>document.querySelector('#tame').innerText.includes('愿意'),null,24000);
      const approach=()=>cmd('act:hart').waitFor({state:'visible'});
      if(touch){
        await click('sneak');await pad(0,-.48,approach);
        await visible('act:hart');
      }else{
        await press('c');await page.keyboard.down('w');await approach();await page.keyboard.up('w');
      }
      await interact();
      await page.locator('.beat').waitFor({state:'visible'});await snap('rhythm');
      if(touch)await visible('pulse');
      // Time the action by the painted gauge. Dispatch DOM events within
      // the frame to remove driver latency, checking the hit point on touch.
      data.beats=[];
      for(let step=0;step<2;step++){
        const reading=await page.evaluate(({step,touch})=>new Promise((done,bad)=>{
          let frames=0;
          const sample=()=>{
            const area=document.querySelector('.beat'),cursor=area?.querySelector('b');
            if(!cursor||++frames>320)return bad(new Error('missing pulse'));
            const zone=area.querySelector('i').style;
            const pos=parseFloat(cursor.style.left),a=parseFloat(zone.left),b=a+parseFloat(zone.width);
            if(area.dataset.step===String(step)&&pos>a+1&&pos<b-1){
              if(touch){
                const button=document.querySelector('#tame [data-do="pulse"]'),r=button.getBoundingClientRect();
                const target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
                if(target?.closest('button')!==button)return bad(new Error('pulse obscured'));
                target.click();
              }else for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{key:'f',code:'KeyF'}));
              done({min:a,cursor:+pos.toFixed(2),max:b});return;
            }
            requestAnimationFrame(sample);
          };
          sample();
        }),{step,touch});
        data.beats.push(reading);
      }
      await panel('join');await snap('join');
      const friends=(await save()).pets;
      assert.equal(friends.find(p=>p.id==='hart').order,'stay');
      await click('order:hart:follow');
      await panel('play');
      await go('gate');
      await wait(()=>{const s=JSON.parse(localStorage.getItem('glf:isle:1:'+document.body.dataset.trip)),d=s.pets.find(p=>p.id==='hart');return Math.hypot(d.x+6,d.z+53)<7.7;},null,24000);
      await snap('gate');await interact();
      await wait(()=>document.querySelector('#objective').innerText.includes('风铃种'));
      await go('camp');await interact();await panel('camp');await click('make:tree');await panel('end');
      const end=await save();data.tracks=end.tracks.length;data.tree=end.built.tree;
      data.orders=end.pets.map(p=>[p.id,p.order]);
      assert.equal(data.tracks,2);assert.equal(data.tree,true);
      assert.deepEqual(data.orders,[['pup','home'],['hart','follow']]);
      await snap(id==='mill'?'second-result':'result');
      if(id==='mill'){
        await click('continue:watch');
        await panel('play');
        const state=await save();
        assert.ok(state.built.mill&&state.built.tree&&state.equip.body==='sail');
        assert.equal(state.activeTrip,'watch');assert.equal(state.id,'mill');
        await menu('party');await snap('new-team');await back();
      }
    }
    if(id==='watch'||id==='mill'){
      await go('wreck');await snap('coast');await interact();
      await wait(()=>document.querySelector('#objective').innerText.includes('准备'));
      await go('camp');await interact();await panel('camp');await snap('prepare');
      await click('light');await panel('play');
      if(touch){
        // First let the dog fight alone. Recover through the actual loss
        // screen without a reload, new wick, or a second save slot.
        await page.waitForSelector('body[data-page="end"]',{timeout:135000});
        await snap('lost');
        const lost=await save();
        data.loss=lost.last;
        assert.ok(!lost.last.held&&lost.last.pets.pup>0&&lost.last.hits===0);
        assert.equal(lost.nights,0);assert.equal(lost.bag.find(r=>r.item==='wick').n,1);
        await click('continue:watch');await panel('camp');await click('light');await panel('play');
        assert.equal((await save()).night.n,1);
      }
      await wait(()=>document.querySelector('#combat').innerText.includes('信号灯'));
      if(touch)await pad(-.085,-.315,walkBriefly);
      else{
        await page.keyboard.down('w');await walkBriefly();await page.keyboard.up('w');
      }
      const cdp=touch?await page.context().newCDPSession(page):null;
      try{
        if(touch){
          const attack=await cmd('attack').boundingBox();
          await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:attack.x+attack.width/2,y:attack.y+attack.height/2}]});
        }else await page.keyboard.down('j');
        await wait(id=>{
          const s=JSON.parse(localStorage.getItem('glf:isle:1:'+id));
          return s.night?.t>9||(!s.night&&s.last);
        },id);
        const current=await save();
        data.position=[current.hero.x,current.hero.z].map(n=>+n.toFixed(2));
        console.log('standing at',...data.position);
        assert.ok(current.hero.z<28.5,'move to the lamp');
        await snap('combat');
        await page.waitForSelector('body[data-page="end"]',{timeout:205000});
      }finally{
        if(touch){
          await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
          await cdp.detach();
        }else await page.keyboard.up('j');
      }
      await snap(id==='mill'?'third-result':'result');
      const result=(await save()).last;
      data.result=result;
      assert.ok(result.hits>0);assert.ok(result.pets[id==='mill'?'hart':'pup']>0);
      assert.equal(result.leaks.west+result.leaks.east,result.max-result.health);
      assert.equal(result.held,true);
      assert.equal(result.scores.west+result.scores.east,11);
      await click('inspect:medal');await click('wear:medal');await back();
      await panel('end');await click('continue:watch');
      if(await page.locator('body').getAttribute('data-page')==='play'){
        await wait(()=>document.querySelector('#interact .use')?.dataset.do==='act:camp');
        await interact();
      }
      await panel('camp');await click('rest');
      await snap('next-night');
      const prepared=await save();
      data.carry={slot:prepared.id,goal:prepared.activeTrip,buildings:prepared.built,equipped:prepared.equip,nights:prepared.nights,day:prepared.days};
      assert.equal(prepared.equip.charm,'medal');assert.equal(prepared.days,2);
      if(id==='mill'){
        assert.equal(await save('watch'),null);assert.equal(await save('trail'),null);
        assert.ok(prepared.built.mill&&prepared.built.tree&&prepared.equip.body==='sail');
      }
    }
    if(id==='portrait'||id==='small'){
      await visible('panel:bag');await visible('act:pup');
      await click('act:pup');await panel('near');await snap('near');
      await click('order:pup:pet');await panel('play');
      await menu('bag');await click('select:berry');await snap('food');
      await visible('feed:berry:pup');
      await click('feed:berry:pup');await click('select:axe');await visible('wear:axe');await click('wear:axe');
      await snap('equipped');
      const equipped=await save();
      data.tool=equipped.equip.weapon;
      data.fed=equipped.bag.find(r=>r.item==='berry')?.n;
      data.xp=equipped.pets[0].xp;
      assert.equal(data.tool,'axe');assert.equal(data.fed,2);assert.equal(data.xp,3);
      await menu('party');await snap('party');await menu('map');await snap('map');
      await click('mark:camp');await click('go:camp');
      await wait(()=>document.querySelector('#interact .use')?.dataset.do==='act:camp');
      await interact();await panel('camp');await snap('camp');await click('warehouse');
      await panel('warehouse');await click('deposit:berry');
      assert.equal((await save()).store.berry,1);
      await click('take:berry');data.returned=(await save()).bag.find(r=>r.item==='berry')?.n;
      assert.equal(data.returned,2);await back();
      await drag(width*.65,height*.45,-width*.39,18);
      await menu('settings');await click('home');await click('play:trail');await panel('play');
      assert.equal((await save()).equip.weapon,'blade');
      await menu('settings');await click('reset:trail');await click('cancel');
      await panel('settings');await click('home');await click('play:mill');await panel('play');
      data.reopened=(await save()).equip.weapon;assert.equal(data.reopened,'axe');
    }
    assert.deepEqual(errors,[]);
    data.completed=true;
    await write(resultFile(id),data);
    console.log('OK',JSON.stringify(data));
  }catch(e){
    await snap('failure').catch(()=>{});
    console.error(errors,await page.evaluate(()=>[document.body.dataset.page,
      document.querySelector('#objective')?.innerText,document.querySelector('#interact')?.innerText,
      document.querySelector('#toast')?.innerText]).catch(()=>null));
    throw e;
  }finally{await page.close();}
}
