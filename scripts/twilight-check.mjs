// Local, disposable browser profile. Drive the actual view with taps or
// keyboard and clicks. Use the open browser's runtime for observations only.
// CHROMIUM_PATH=/usr/bin/chromium node scripts/twilight-check.mjs http://127.0.0.1:3000/camp61/act/ /tmp/visit touch
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { revisit } from './twilight-revisit.mjs';
import { startTrace, endTrace } from './twilight-trace.mjs';
import { walkTo } from './walk-to.mjs';
import { twilight } from './twilight.mjs';
import { workshop } from './daybreak.mjs';
import { digest } from './review-receipt.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const [base,out,device='desktop']=process.argv.slice(2);
const url=new URL(base);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && out && ['desktop','touch','story','forest','retry','hover','render','sortie','revisit','armory','recovery','sight','intercept','gift','arrange','arrange-touch'].includes(device));
url.searchParams.set('level','twilight');
const spec=twilight(workshop());
const level=await (await fetch(new URL('levels/twilight.json',url))).json();
assert.equal(digest(level),digest(spec));
const touch=device==='touch'||device==='arrange-touch', compact=['story','forest','retry','hover','sortie','revisit','armory','recovery','sight','intercept'].includes(device);
const viewport=device==='render'?{width:960,height:600}:touch?{width:390,height:844}:compact?{width:920,height:560}:{width:1080,height:668};
const checks={device,viewport,level:digest(level),shots:[],errors:[]};
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  // Continue a real, local epilogue recorded by the revisit route.
  const storageState=device==='gift' || (device.startsWith('arrange') && process.argv[5]) ? JSON.parse(await fs.readFile(process.argv[5],'utf8')) : undefined;
  if(storageState){
    assert.equal(storageState.cookies.length,0);
    assert.deepEqual(storageState.origins.map(o=>o.origin),[url.origin]);
    assert.deepEqual(storageState.origins[0].localStorage.map(k=>k.name),['glf-save:twilight']);
  }
  const p=await browser.newPage({viewport,storageState,deviceScaleFactor:device==='render'?.75:compact ? .7 : 1,hasTouch:touch,isMobile:touch});
  p.on('pageerror',e=>checks.errors.push(e.message));
  p.setDefaultTimeout(75000);
  if (device==='story' || device==='revisit') await p.addInitScript(()=>{
    const proto=WebGL2RenderingContext.prototype;
    const attach=proto.attachShader, source=proto.shaderSource, link=proto.linkProgram;
    const names=new WeakMap(), tags=new WeakMap();
    window.latePrograms=[];
    proto.shaderSource=function(shader,code) {
      names.set(shader,code.split('\n').filter(l=>/^#define (SHADER_TYPE|USE_(COLOR|INSTANCING|FOG|MAP)|DOUBLE_SIDED|FLIP_SIDED|HAS_NORMAL|OPAQUE)/.test(l)).map(l=>l.slice(8)).join(' '));
      return source.call(this,shader,code);
    };
    proto.attachShader=function(program,shader) {
      tags.set(program,names.get(shader));
      return attach.call(this,program,shader);
    };
    proto.linkProgram=function(program) {
      if (window.__act?.view.drawing.calls) window.latePrograms.push([__act.steps,tags.get(program)]);
      return link.call(this,program);
    };
  });
  const tap=el=>touch?el.tap():el.click();
  const pick=(where,text)=>{
    // A tap on ground may open the sheet on a later frame. Wait for the
    // action itself, never fall back to a same-named preview button.
    const action=p.locator(where+' button:not([data-peek])').filter({hasText:text});
    const checkout=p.locator(where+' [data-i][aria-label^="'+text+' "]');
    return tap((where==='.choice' ? action.or(checkout) : action).first());
  };
  const talk=()=>touch?tap(p.locator('.touch-btn.talk')):p.keyboard.press('f',{delay:180});
  const steps=async(n=10)=>p.waitForFunction(k=>window.__act.steps>=k,await p.evaluate(()=>__act.steps)+n);
  const shot=async name=>{
    await p.evaluate(async()=>{for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);});
    await p.waitForTimeout(280);
    const file=device+'-'+name+'.jpg';
    await p.screenshot({path:path.join(out,file),quality:92});
    const data=await p.evaluate(()=>{
      const a=__act, {crew,wallet,bag}=a.world.state;
      const line=a.mods.find(m=>m.id==='line');
      const w=a.mods.find(m=>m.id==='waves').readout();
      return {feet:a.ch.feet,models:a.view.residency?.(),guard:line.readout().guard.hp,weapon:a.world.state.equip.weapon,cycle:a.level.cycle,hour:w.hour,wave:w.wave,gold:wallet.gold,roster:crew.roster,bag,towers:line.readout().put.map(t=>t.kind)};
    });
    console.log(file,data.gold);
    checks.shots.push({file,...data});
    return data;
  };
  // Mouse and touch pin the same wheel. A held Tab selects on release.
  const equip=async (category,method='click',name=null)=>{
    if(touch) await tap(p.locator('.touch-btn.wheel'));
    else if(method==='hold') await p.keyboard.down('Tab');
    else await pick('.modebar','武器');
    const wheel=p.locator('.hud.wheel');
    await wheel.waitFor({state:'visible'});
    const slot=wheel.locator('button.slot').filter({hasText:category});
    if(method==='hold'){
      await slot.hover();
      await p.waitForFunction(()=>__act.wheel.readout()?.pick?.kind==='weapon');
      await p.keyboard.up('Tab');
    } else {
      await tap(slot);
      const mid=wheel.locator('.mid');
      await mid.filter({hasText:'装备'}).waitFor({state:'visible'});
      if(name)await shot(name);
      await tap(mid);
    }
    await wheel.waitFor({state:'hidden'});
    await steps(10);
    assert.equal(await p.evaluate(()=>!!__act.cb.hero.wpn.aim),category==='远程');
  };
  const opened=()=>p.waitForFunction(()=>window.__act?.steps>15 && !document.querySelector('#curtain.on'));
  const choosePost=async id=>{
    const [x,y]=await p.evaluate(id=>{
      const a=__act, t=a.mods.find(m=>m.id==='line').targets().find(o=>o.id===id);
      return a.view.project(t.at);
    },id);
    if(touch)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
    await p.locator('.choice.deploy, .choice.fort').waitFor({state:'visible'});
  };
  await p.goto(url.href);
  await opened();
  const start=await shot('camp');
  assert.deepEqual(start.roster,[]);
  // A missing trail attribute reads as zero in the shader. The atlas
  // still shows every road in that case, so check the drawn tiles.
  const ground=await p.evaluate(()=>{
    const tiles=[];
    __act.view.scene.traverse(m=>{
      const a=m.geometry?.attributes;
      if(a?.vcolor && m.geometry.index?.count>2000) tiles.push(a.trail);
    });
    return {count:tiles.length,shared:tiles.every(t=>t && t===tiles[0]),
      paint:tiles[0]?.array.some(x=>x>0)};
  });
  assert.ok(ground.count>1 && ground.shared && ground.paint);
  checks.ground=ground;
  const claimGift=async()=>{
    const receipt=()=>p.evaluate(()=>{
      const a=__act, name=a.level.waves.watch.reunion;
      return {opened:a.mods.find(m=>m.id==='things').readout().opened.includes(name),
        seal:a.world.bag.count('seal'),tonic:a.world.bag.count('tonic'),
        prompt:a.mods.find(m=>m.id==='waves').chips().some(c=>c.text.includes('地图选商队谢礼'))};
    });
    const before=await receipt();
    assert.equal(before.opened,false);
    for(const [x,z] of [[3.8,2.8],[0,2.61],[-4,2.62],[-7.94,3.86]])await walkTo(p,false,x,z);
    await steps(8);
    await shot('caravan');
    await talk();
    const box='.panel.exchange';
    await pick(box,'松蜜药剂');
    await pick(box,'拿取 1 个');
    await shot('choose');
    await pick(box,'关闭');
    await steps(8);
    const partial=await receipt();
    assert.equal(partial.tonic,before.tonic+1);
    assert.equal(partial.seal,before.seal);
    assert.equal(partial.opened,false);
    await talk();await pick(box,'全部拿取');await pick(box,'关闭');
    await steps(18);
    const after=await receipt();
    assert.deepEqual(after,{opened:true,seal:before.seal+1,tonic:before.tonic+2,prompt:false});
    await shot('claimed');
    await p.reload();await opened();await steps(14);
    assert.deepEqual(await receipt(),after,'刷新保留奖品和开启状态');
    checks.gift={before,after,reloaded:true};
  };
  if(device==='gift'){
    assert.equal(start.cycle,spec.waves.watch.chapters.length);
    await claimGift();
  }else if(device.startsWith('arrange')){
    // The same path works from an empty plot and a previous three-night save.
    const button=t=>pick('.modebar',t);
    const order=k=>tap(p.locator('.choice [data-order="'+k+'"]'));
    const walls=()=>p.evaluate(()=>__act.mods.find(m=>m.id==='line').readout().put.filter(t=>t.span));
    await button('俯视');
    await steps(12);
    await shot('map');
    await choosePost('post5');
    await order('turn');
    await shot('aim');
    await pick('.choice','拒马');
    await steps(8);
    const placed=await shot('built');
    assert.equal(placed.gold,start.gold-18);
    const [initial]=await walls();
    await choosePost('post5');
    await order('turn');
    await shot('turn');
    assert.notEqual((await walls())[0].yaw,initial.yaw);
    await order('move');await steps();
    await button('45°');
    const [x,y]=await p.evaluate(()=>__act.view.project([0,__act.level.groundAt(0,6),6]));
    if(touch)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
    await steps();
    const moved=await shot('moved');
    const [current]=await walls();
    assert.equal(moved.gold,placed.gold);
    assert.deepEqual([current.at[0],current.at[2]],[0,6]);
    assert.equal(current.id,initial.id);
    await choosePost('post5');
    await pick('.choice','松木连弩');
    await steps();
    const reused=await shot('reused');
    assert.equal(reused.towers.length,start.towers.length+2);
    await button('转视角');
    await steps();
    await shot('orbit');
    await button('看营火');
    await steps();
    checks.arranged={initial,current,previous:start.towers.length};
    if(!touch && !storageState) {
      await button('开战');await steps(15);
      await button('俯视');await steps();
      await button('指定集火');
      const target=await p.waitForFunction(()=>{
        const {view,mods}=__act;
        for(const f of mods.find(m=>m.id==='line').threats) {
          const [x,y,z]=f.ch.feet;
          const a=view.project([x,y+f.ch.T.height*.55,z]);
          if(a && a[1]>innerHeight*.26 && a[1]<innerHeight*.8)return a;
        }
      });
      await p.mouse.click(...await target.jsonValue());
      await p.waitForFunction(()=>!document.querySelector('.watch-target').hidden);
      checks.marked=await p.evaluate(()=>__act.mods.find(m=>m.id==='line').marked.name);
      await shot('marked');
      assert.ok(!await p.locator('.pchip').filter({hasText:'空地'}).isVisible());
      await button('取消集火');
      await steps();
      assert.equal(await p.evaluate(()=>__act.mods.find(m=>m.id==='line').marked),null);
    }
  }else if(device==='intercept'){
    // Turn to face the northern road with a camera drag. No tower or
    // companion can account for the damage observed in this encounter.
    await walkTo(p,false,6.3,7);
    await walkTo(p,false,.32,8.5);
    for(let i=0;i<2;i++){
      await p.evaluate(()=>{
        const {cam}=__act, yaw=Math.atan2(Math.sin(cam.yaw),Math.cos(cam.yaw));
        document.querySelector('#view').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}));
        window.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,
          movementX:Math.round(yaw/.0024),movementY:Math.round((.29-cam.pitch)/.0024)}));
        window.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,button:0}));
      });
      await steps(8);
    }
    await shot('road');
    const markers=()=>p.evaluate(()=>__act.view.labels.children.filter(m=>
      m.visible && (m.userData.post || m.userData.resident)).map(m=>m.userData.post || m.userData.resident));
    assert.ok((await markers()).length,'白昼仍显示路标');
    await pick('.modebar','开战');
    const near=d=>p.waitForFunction(limit=>__act.cb.foes.some(f=>
      f.lane && !f.dormant && !f.gone && f.hp>0 &&
      Math.hypot(f.ch.feet[0]-__act.ch.feet[0],f.ch.feet[2]-__act.ch.feet[2])<limit),d);
    await near(12);
    await shot('incoming');
    assert.deepEqual(await markers(),[],'防守时隐藏路牌和居民名牌');
    await near(4.3);
    await p.keyboard.press('q',{delay:180});
    const duel=()=>p.evaluate(()=>__act.cb.foes.filter(f=>f.lane && !f.dormant)
      .map(f=>({id:f.id,hp:f.hp,max:f.hpMax,d:Math.hypot(f.ch.feet[0]-__act.ch.feet[0],f.ch.feet[2]-__act.ch.feet[2])})));
    checks.duel=[];
    for(let i=0;i<10;i++){
      await p.keyboard.down('j');
      await steps(5);
      await p.keyboard.up('j');
      await steps(7);
      const group=await duel();
      checks.duel.push(group);
      if(i===1 || i===5)await shot('cut-'+i);
    }
    assert.ok(checks.duel.flat().some(f=>f.hp<f.max),'没有其他守军时由主角近战命中');
    const after=await shot('after');
    assert.equal(after.towers.length,0);
  }else if(device==='render'){
    // Include the shadow pass. Compare identical inputs using the same
    // build of Chromium, viewport and renderer, without a second client.
    checks.frames=[];
    await p.evaluate(()=>{
      const sc=__act.view.scene, prior=sc.onAfterRender;
      let then;
      window.__campSamples=[];
      sc.onAfterRender=function(renderer,scene,camera,...rest){
        prior.call(this,renderer,scene,camera,...rest);
        if(camera!==__act.view.camera)return;
        const now=performance.now();
        const {render,memory}=renderer.info;
        if(then)window.__campSamples.push([Math.round(now-then),render.calls,render.triangles,memory.geometries,memory.textures]);
        then=now;
      };
    });
    const sample=async(name,n=40)=>{
      const {rows,feet,yaw}=await p.evaluate(async count=>{
        const samples=window.__campSamples;
        samples.length=0;
        for(let i=0;i<count+5;i++)await new Promise(requestAnimationFrame);
        return {rows:samples.slice(-count),feet:__act.ch.feet,yaw:__act.cam.yaw};
      },n);
      assert.equal(rows.length,n);
      const q=(i,f=.5)=>rows.map(r=>r[i]).sort((a,b)=>a-b)[Math.floor((n-1)*f)];
      checks.frames.push({name,feet,yaw,samples:n,ms:q(0),p95:q(0,.95),calls:q(1),tri:q(2),geo:q(3),tex:q(4)});
      console.log(name,n,q(0),q(1),q(2));
    };
    await steps(45);
    await sample('camp');
    await pick('.modebar','俯视');
    await steps(32);
    await sample('overhead');
    await pick('.modebar','回到主角');
    await steps(18);
    for(let i=0;i<3;i++){
      await talk();
      await pick('.choice','往返');
      await steps(32);
      assert.ok(await p.evaluate(()=>__act.ch.feet[0]>100));
      await sample('town'+i,i===0?40:20);
      await pick('.modebar','回营');
      await steps(35);
      assert.ok(await p.evaluate(()=>__act.ch.feet[0]<12));
      await sample('home'+i,20);
    }
  } else if(device==='hover') {
    await pick('.modebar','俯视');
    await steps(10);
    await choosePost('watch-3');
    await pick('.choice','远射重弩');
    await steps(6);
    const [x,y]=await p.evaluate(()=>{
      const a=__act;
      const post=a.mods.find(m=>m.id==='line').targets().find(o=>o.id==='watch-3');
      return a.view.project(post.at);
    });
    await p.mouse.move(x,y);
    await p.locator('.pchip').filter({hasText:'远射重弩'}).waitFor({state:'visible'});
    await shot('north');
    const overlap=await p.evaluate(()=>{
      const chip=document.querySelector('.pchip').getBoundingClientRect();
      return [...document.querySelectorAll('.z.notice:not([hidden]) span,.z.status .c')].some(el=>{
        const rect=el.getBoundingClientRect();
        return rect.right>chip.left && rect.left<chip.right && rect.top<chip.bottom && rect.bottom>chip.top;
      });
    });
    assert.equal(overlap,false);
    // Compare radius, scarcity and payments before buying anything on the
    // second post. The field should stay visible even after a phone resize.
    await choosePost('post1');
    const deck=p.locator('.choice.deploy');
    const peek=async name=>tap(deck.getByRole('button',{name:'预览'+name,exact:true}));
    await peek('霜冻阵');
    assert.match(await deck.locator('.fort-scope').innerText(),/4\.3 米/);
    const old=await p.locator('.fort-projection').innerHTML();
    await peek('远射重弩');
    assert.notEqual(await p.locator('.fort-projection').innerHTML(),old);
    assert.ok(await deck.getByRole('button',{name:/^长弓林卫 /}).isDisabled());
    await p.keyboard.press('6');
    const remaining=await shot('range');
    assert.equal(remaining.gold,start.gold-39);
    assert.deepEqual(remaining.towers,['ballista']);
    await pick('.choice','松木连弩');
    await steps(8);
    await choosePost('post1');
    assert.equal(await deck.locator('[data-row]').count(),2);
    assert.equal(await deck.locator('.fort-pay button:disabled').count(),4);
    assert.match(await deck.innerText(),/缺琥珀晶/);
    for(const size of [{width:390,height:844},{width:844,height:390}]){
      await p.setViewportSize(size);
      await p.waitForFunction(()=>{
        const box=document.querySelector('.choice.deploy');
        if(!box || box.scrollWidth>box.clientWidth) return false;
        const a=__act,post=a.mods.find(m=>m.id==='line').targets().find(t=>t.id==='post1');
        const [x,y]=a.view.project(post.at) || [];
        const b=box.getBoundingClientRect();
        return x<b.left || y<b.top || x>b.right || y>b.bottom;
      });
      await shot('upgrade-'+size.width);
    }
    await pick('.choice','拆除');
    await tap(deck.getByRole('button',{name:'保留',exact:true}));
    await steps();
    assert.deepEqual((await shot('retained')).towers,['ballista','turret']);
  } else if (device==='retry') {
    const doc=await p.evaluate(()=>{
      window.lastScene=__act.view.scene;
      return {origin:performance.timeOrigin,yaw:__act.cam.yaw};
    });
    await pick('.modebar','开战');
    for(let i=0;i<3;i++){
      await p.waitForFunction(()=>__act.mods.some(m=>m.lost || m.intermission),null,{timeout:225000});
      if(await p.evaluate(()=>__act.mods.some(m=>m.lost)))break;
      await pick('.modebar','下一波');
    }
    await p.waitForFunction(()=>window.__act?.mods.find(m=>m.id==='waves').waitingForCall(),null,{timeout:90000});
    await opened();
    const resumed=await p.evaluate(()=>({origin:performance.timeOrigin,yaw:__act.cam.yaw}));
    assert.deepEqual(resumed,doc);
    assert.ok(await p.evaluate(()=>window.lastScene===__act.view.scene));
    checks.resumed={sameScene:true,samePage:true,heading:resumed.yaw};
    const retry=await shot('morning');
    const notices=await p.locator('body').innerText();
    assert.doesNotMatch(notices,/营火熄灭了/,'回到清晨不残留上一夜的失守提示');
    assert.equal(retry.cycle,0);
    assert.equal(retry.hour,'day');
    assert.equal(retry.wave,0);
    assert.equal(retry.gold,start.gold);
    await pick('.modebar','俯视');
    await steps(10);
    await choosePost('post1');
    await pick('.choice','松木连弩');
    await steps();
    assert.deepEqual((await shot('rebuild')).towers,['turret']);
  } else if (device==='sortie') {
    const trip=spec.waves.watch.outings.find(a=>a.kind==='tracks');
    const { steps:tracks,hide }=trip.days[0];
    const walk=async points=>{
      await p.keyboard.down('Shift');
      try { for (const [x,z] of points) await walkTo(p,false,x,z); }
      finally { await p.keyboard.up('Shift'); }
      await steps(12);
    };
    await tap(p.locator('canvas.minimap'));
    assert.equal(await p.locator('.destinations button').count(),3);
    await shot('shortlist');
    await pick('.destinations',trip.name);
    await equip('远程','click','wheel');
    await walk([[4,4],[-4,6],[-10,11]]);
    await shot('tracks');
    await walk(tracks);
    const key=code=>p.keyboard.press(code,{delay:165});
    await key('q');
    await key('j');
    await p.waitForFunction(id=>__act.cb.readout().aimOn===id,trip.enemy,{timeout:12000});
    await shot('lock');
    for(let i=0;i<4;i++){
      if(await p.evaluate(id=>__act.cb.foes.find(f=>f.id===id).hp<=0,trip.enemy))break;
      await key('j');
      await steps(64);
    }
    assert.ok(await p.evaluate(id=>__act.cb.foes.find(f=>f.id===id).hp<=0,trip.enemy));
    await walk([hide]);
    await shot('hide');
    await talk();
    await p.locator('.choice').waitFor({state:'visible'});
    const prize=await shot('loot');
    assert.ok(prize.bag.some(b=>b.item===trip.item && b.n===1));
    await pick('.choice','带收获回营');
    await steps();
    const back=await shot('home');
    assert.equal(back.wave,0);
    assert.ok(Math.hypot(back.feet[0],back.feet[2])<10);
    await pick('.modebar','俯视');
    await steps();
    await choosePost('post1');
    await pick('.choice','长弓林卫');
    await steps();
    const paid=await shot('hire');
    assert.equal(paid.gold,start.gold-1);
    assert.ok(!paid.bag.some(b=>b.item===trip.item));
    await pick('.modebar','开战');
    await steps(90);
    await pick('.modebar','俯视');
    // Observe a single release. The view can skip simulation steps.
    checks.flight=await p.evaluate(async()=>{
      const rows=[];
      let id;
      const start=__act.steps;
      do {
        await new Promise(requestAnimationFrame);
        const a=__act.cb.arrows.find(x=>id ? x.id===id : x.from.id.endsWith('-longbow'));
        if (!a) { if(id) break; continue; }
        id=a.id;rows.push({id,by:a.from.id,t:a.t,at:a.pos,vy:a.vel[1]});
      } while(__act.steps<start+900);
      return rows;
    });
    const flight=checks.flight;
    assert.ok(flight.length>=2 && flight[0].vy>flight.at(-1).vy);
    assert.ok(flight[0].t<flight.at(-1).t);
    await shot('defense');
  } else if (device==='forest') {
    // Start at the actual spawn. Picking a destination must not move the
    // hero, and the low tree crown should no longer block this approach.
    await tap(p.locator('canvas.minimap'));
    await pick('.atlas','全部地点');
    await pick('.atlas','林地');
    await steps();
    const route=await shot('route');
    assert.ok(Math.hypot(route.feet[0]-start.feet[0],route.feet[2]-start.feet[2])<.1);
    const [,x,z]=spec.waves.watch.places.find(([place])=>place==='林地');
    await walkTo(p,false,x,z);
    const end=await shot('arrive');
    assert.ok(Math.hypot(end.feet[0]-x,end.feet[2]-z)<2.3);
  } else if(device==='sight') {
    // Shooting next to the driver moves the head prompt over the
    // expanded weapon & reload row. The interaction must stay usable.
    await tap(p.locator('canvas.minimap'));
    await pick('.destinations','晶矿');
    await equip('远程');
    await p.keyboard.press('j',{delay:150});
    await p.waitForFunction(()=>__act.cb.readout().aiming);
    await steps(15);
    await p.keyboard.press('j',{delay:150});
    await p.waitForFunction(()=>__act.cb.hero.reloadT>0);
    const action=p.locator('.fchip:visible, .z.prompt:visible').filter({hasText:'驿站服务'});
    const key=await action.boundingBox(), status=await p.locator('.z.status').boundingBox();
    assert.ok(key && status);
    assert.ok(key.x>=status.x+status.width || key.x+key.width<=status.x ||
      key.y>=status.y+status.height || key.y+key.height<=status.y);
    await shot('reload');
    await talk();
    await p.locator('.choice button').filter({hasText:'往返'}).first().waitFor({state:'visible'});
    assert.equal(await action.count(),0);
    await shot('ticket');
    await p.keyboard.press('Escape');
    await action.waitFor({state:'visible'});
  } else if(device==='recovery') {
    // Take the same hazardous road, this time staying in the wild
    // fighter's reach to distinguish a return on foot from respawning.
    await p.keyboard.down('Shift');
    try {
      for(const [x,z] of [[4,-3],[0,-8],[0,-15],[0,-25],[0,-35]]) await walkTo(p,false,x,z);
    } finally {await p.keyboard.up('Shift');}
    await p.waitForFunction(()=>__act.cb.hero.hp<__act.cb.hero.hpMax);
    const hit=await shot('hurt');
    const drops=()=>p.evaluate(()=>__act.mods.find(m=>m.id==='things').readout().pickups);
    const here=await drops();
    await p.waitForFunction(()=>__act.cb.hero.hp<=0,null,{timeout:125000});
    await shot('down');
    await p.getByText('已回到复活点',{exact:false}).first().waitFor({state:'visible'});
    const back=await shot('returned');
    assert.equal(back.hour,'day');
    assert.equal(back.cycle,start.cycle);
    assert.equal(back.gold,hit.gold);
    assert.deepEqual(back.bag,hit.bag);
    assert.deepEqual(await drops(),here);
    assert.ok(Math.hypot(back.feet[0]-start.feet[0],back.feet[2]-start.feet[2])<1);
    assert.ok(await p.evaluate(()=>__act.cb.hero.hp===__act.cb.hero.hpMax));
  } else if(device==='armory') {
    // A third weapon from the actual shop. Check cancellation, mouse
    // cycling over a slot, choosing by click, and the entire quick-swap order.
    await talk();await pick('.choice','往返');await steps(18);
    await walkTo(p,false,117,-6.9);await walkTo(p,false,117,1.7);
    await steps();await talk();
    const shop=p.locator('.hud.panel');
    await shop.locator('[data-a="0"]').first().waitFor({state:'visible'});
    await shot('shop');
    await pick('.hud.panel','购买');
    await p.waitForFunction(()=>__act.world.bag.count('axe')===1); // the shop pauses simulation steps
    const bought=await shot('bought');
    assert.ok(bought.bag.some(b=>b.item==='axe'));
    await shop.locator('[data-x]').click();await steps();
    await pick('.modebar','回营');await steps(14);
    const ring=p.locator('.hud.wheel'), melee=ring.locator('.slot').filter({hasText:'近战'});
    await p.keyboard.down('Tab');
    await melee.hover();await steps(6);
    await p.mouse.wheel(0,100);
    await ring.locator('.mid').filter({hasText:'赤铜弯刀'}).waitFor({state:'visible'});
    await shot('scrolled');
    await p.keyboard.press('Escape',{delay:160});
    await steps(20);assert.ok(!await ring.isVisible());
    await p.keyboard.up('Tab');await steps();
    assert.equal(await p.evaluate(()=>__act.world.state.equip.weapon),start.weapon);
    await pick('.modebar','武器');await melee.click();await steps(6);await melee.click();
    const confirm=ring.locator('.mid').filter({hasText:'赤铜弯刀'});
    await confirm.waitFor({state:'visible'});await shot('select');
    await confirm.click();await steps(12);
    assert.equal((await shot('equipped')).weapon,'axe');
    for(const item of ['field-bow',start.weapon,'axe']){
      await p.keyboard.down('b');await steps(38);await p.keyboard.up('b');await steps(6);
      assert.equal((await shot('swap-'+item)).weapon,item);
    }
  } else if (device==='story' || device==='revisit') {
    // Run with or without exploration. Build only via projected
    // sites, let the towers fight and use both exits from the dawn report.
    const doc=await p.evaluate(()=>{window.lastScene=__act.view.scene;return performance.timeOrigin;});
    const nights=[
      [['post1','松木连弩'],['post6','远射重弩']],
      [['post3','远射重弩'],['post2','远射重弩'],['watch-0','松木连弩']],
      [['watch-2','远射重弩'],['watch-3','远射重弩']]
    ];
    for (const [i,builds] of nights.entries()) {
      if(device==='revisit') await revisit({p,area:spec.waves.watch.outings.find(o=>o.kind==='ore'),day:i,shot,steps,pick,equip});
      await pick('.modebar','俯视');
      await steps(12);
      for(const [place,name] of builds) {
        await choosePost(place);
        await pick('.choice',name);
        await steps(8);
      }
      if(device==='revisit') {
        const post=['post6','post2','watch-2'][i];
        await choosePost(post);
        const before=await shot('pay-'+(i+1));
        await p.keyboard.press('2',{delay:150}); // second visible price is material, not gold
        await steps(12);
        const after=await shot('upgraded-'+(i+1));
        const item=spec.waves.watch.outings.find(o=>o.kind==='ore').item;
        const count=s=>s.bag.filter(b=>b.item===item).reduce((n,b)=>n+b.n,0);
        assert.equal(after.gold,before.gold);
        assert.equal(count(before)-count(after),3);
      }
      const ready=await shot('ready-'+(i+1));
      assert.equal(ready.cycle,i);
      assert.equal(ready.wave,0);
      assert.equal(ready.hour,'day');
      await startTrace(p);
      await pick('.modebar','开战');
      if(device==='revisit') {
        await steps(55);
        await pick('.modebar','俯视');
      }
      for(let w=1;w<=2;w++){
        await p.waitForFunction(w=>__act.mods.some(m=>m.id==='waves' && m.intermission && m.readout().wave===w),w,{timeout:300000});
        await steps(12);
        if(w===1)await shot('intermission-'+(i+1));
        await pick('.modebar','下一波');
      }
      await p.waitForFunction(()=>__act.mods.find(m=>m.id==='waves').readout().wave===3);
      await shot('last-wave-'+(i+1));
      if(i===2) {
        // Start with the same seven bows as the failed run. Once the ward
        // actually appears the player can still add a trap in front of camp.
        await p.waitForFunction(()=>__act.cb.foes.some(f=>f.arrowWard),null,{timeout:240000});
        await shot('ward');
        const gauge=await p.evaluate(()=>{
          const b=__act.mods.find(m=>m.id==='waves').readout().boss;
          const el=document.querySelector('.siege-health');
          return {
            name:b.name,hp:b.hp,max:b.hpMax,
            shown:el?.getBoundingClientRect().width>0 && el.classList.contains('ward'),
            text:el?.textContent, hint:__act.cb.foes.find(f=>f.id===b.id)?.arrowWard,
            fill:el?.querySelector('i')?.style.transform
          };
        });
        assert.ok(gauge.shown && gauge.text.includes(gauge.name) && gauge.text.includes(gauge.hint));
        const k=Number(gauge.fill.match(/^scaleX\(([0-9.]+)\)$/)?.[1]);
        assert.ok(Math.abs(k-gauge.hp/gauge.max)<.0001);
        checks.siege=gauge;
        if (await p.locator('.modebar button').filter({hasText:'俯视'}).first().isVisible()) await pick('.modebar','俯视');
        await steps(8);
        const [x,y]=await p.evaluate(()=>__act.view.project([-1.4,__act.level.groundAt(-1.4,4.05),4.05]));
        await p.mouse.click(x,y);
        await pick('.choice','火油阵');
        await p.waitForFunction(()=>__act.cb.foes.some(f=>f.type==='monarch' && f.raged && !f.arrowWard));
        const oil=await shot('oil');
        assert.equal(await p.locator('.siege-health.ward:visible').count(),0);
        assert.ok(oil.towers.includes('oil'));
      }
      await p.locator('.modebar button').filter({hasText:'战报'}).waitFor({state:'visible',timeout:300000});
      await p.waitForTimeout(2400);
      assert.equal(await p.evaluate(()=>__act.panel.isOpen()),false,'守完不弹窗');
      await shot('field-'+(i+1));
      if(i===0){
        const loot=()=>p.evaluate(()=>{
          const {ch,mods}=__act;
          const distance=d=>Math.hypot(ch.feet[0]-d.at[0],ch.feet[2]-d.at[2]);
          return mods.find(m=>m.id==='things').spoils.sort((a,b)=>distance(a)-distance(b)).map(({id,at})=>({id,at}));
        });
        const before=await loot();
        assert.ok(before.length,'战报出现后仍有战利品等候捡取');
        const {id,at}=before[0];
        await walkTo(p,false,at[0],at[2]);
        await steps(8);
        const after=await loot();
        assert.ok(!after.some(s=>s.id===id) && after.length<before.length);
        checks.cleanup={before:before.length,after:after.length};
        await shot('picked');
      }
      await pick('.modebar','战报');
      await p.locator('.hud.panel [data-x]').waitFor({state:'visible'});
      const trace=await endTrace(p);
      Object.assign(trace,await p.evaluate(()=>({latePrograms:window.latePrograms, navigation:__act.cb.nav.stats})));
      await fs.writeFile(path.join(out,'night-'+(i+1)+'.json'),JSON.stringify(trace));
      console.log('night',i+1,JSON.stringify(trace.volley),trace.peakShooters);
      if(device==='story' && await p.evaluate(()=>!!__act.build?.routes?.twilight && __act.view.drawing.active==='cel')){
        assert.ok(trace.navigation?.restored>0 && trace.navigation.generated===0,'当夜应复用已发布体型的导航');
        assert.deepEqual(trace.latePrograms,[],'当夜第一帧后不应再链接着色程序');
      }
      const dawn=await shot('dawn-'+(i+1));
      assert.equal(dawn.hour,'dawn');
      assert.equal(dawn.wave,3);
      if(i===0){
        await pick('.hud.panel','继续探索');
        await steps(12);
        assert.equal(await p.evaluate(()=>__act.level.cycle),i);
        await pick('.modebar','战报');
      }
      await pick('.hud.panel','回营整备');
      await p.waitForFunction(n=>window.__act?.level?.cycle===n,i+1);
      await steps(10);
      assert.equal(await p.evaluate(()=>performance.timeOrigin),doc);
      assert.ok(await p.evaluate(()=>window.lastScene===__act.view.scene));
      assert.ok(await p.evaluate(()=>Math.abs(__act.cam.yaw-__act.level.spawnYaw)<1e-4));
      await opened();
      // Save the fresh, isolated local profile for debugging a later day's inputs.
      if(device==='revisit') await p.context().storageState({path:path.join(out,'dawn-'+(i+1)+'.json')});
    }
    const end=await shot('home');
    assert.equal(end.cycle,3);
    assert.equal(end.hour,'day');
    assert.ok(end.towers.length);
    await p.reload();
    await opened();
    const saved=await shot('reload');
    assert.deepEqual(saved.towers,end.towers);
    assert.equal(saved.cycle,end.cycle);
    assert.equal(saved.gold,end.gold);
    await tap(p.locator('canvas.minimap'));
    await pick('.atlas','全部地点');
    await p.locator('.atlas button').filter({hasText:'商队谢礼'}).first().waitFor({state:'visible'});
    await shot('gift');
    await p.keyboard.press('Escape',{delay:160});
    await p.locator('.atlas').waitFor({state:'hidden'});
    await claimGift();
  } else {
    await tap(p.locator('canvas.minimap'));
    await p.locator('.atlas').waitFor({state:'visible'});
    assert.equal(await p.locator('.destinations button').count(),3);
    assert.match(await p.locator('.destinations').innerText(),/远程/);
    await shot('nearby');
    if(touch){
      const cards=await p.locator('.destinations button').evaluateAll(bs=>bs.map(b=>b.getBoundingClientRect().bottom));
      assert.ok(cards.every(edge=>edge<viewport.height));
      await pick('.destinations','晶矿');
      await steps();
      await equip('远程','click','wheel');
      await steps();
      // one thumb: held it raises and draws, let go it flies
      const trigger=await p.locator('.touch-btn.attack').boundingBox();
      const thumb=await p.context().newCDPSession(p);
      const press=(type,on)=>thumb.send('Input.dispatchTouchEvent',{type,touchPoints:on?[{x:trigger.x+trigger.width/2,y:trigger.y+trigger.height/2,id:1}]:[]});
      await press('touchStart',true);
      await steps(70);
      await shot('raise');
      assert.ok(await p.evaluate(()=>__act.cb.readout().aiming));
      const goal=await p.locator('.z.task .goal').boundingBox();
      const actions=await p.locator('.modebar').boundingBox();
      assert.ok(goal.x+goal.width<actions.x || goal.y>actions.y+actions.height);
      await press('touchEnd',false);
      await p.waitForFunction(()=>__act.cb.arrows.length>0);
      await shot('shot');
      await equip('近战');
      await steps(16);
      assert.equal(await p.evaluate(()=>__act.cb.hero.wpnId),'blade');
      await tap(p.locator('canvas.minimap'));
    }
    await pick('.atlas','全部地点');
    assert.match(await p.locator('.found-caches').innerText(),/0 *\/ *13/);
    await shot('atlas');
    await pick('.atlas','加途经点');
    await pick('.destinations','芦湾渡口');
    assert.match(await p.locator('.atlas .hint').innerText(),/先到芦湾渡口/);
    await pick('.destinations','赤石关');
    await steps();
    assert.match(await p.locator('.goal').innerText(),/芦湾渡口.*赤石关/);
    await tap(p.locator('canvas.minimap'));
    await shot('detour');
    const rect=await p.locator('.atlas canvas').boundingBox();
    const mark=async(u,v)=>{
      const x=rect.x+rect.width*u,y=rect.y+rect.height*v;
      if(touch) await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
    };
    await mark(.08,.27);
    assert.match(await p.locator('.atlas .hint').innerText(),/陆地/);
    await mark(.5,.11);
    await steps();
    assert.match(await p.locator('.goal').innerText(),/我的标记/);
    const metres=parseFloat(await p.locator('.goal .far').innerText());
    const [cx,cz,span]=spec.waves.watch.chart;
    const straight=Math.hypot(start.feet[0]-cx,start.feet[2]-cz-.39*span);
    assert.ok(Math.abs(metres-straight)<2);
    await shot('flag');
    await tap(p.locator('canvas.minimap'));
    await pick('.atlas','取消引路');
    await steps();
    if(await p.locator('.goal').isVisible()) assert.doesNotMatch(await p.locator('.goal').textContent(),/我的标记/);
    await tap(p.locator('canvas.minimap'));
    await pick('.atlas','晶矿');
    await steps();
    await shot('route');
    await talk();
    await pick('.choice','往返');
    await steps(18);
    await shot('town');
    await walkTo(p,touch,106,1.62);
    await steps();
    await talk();
    await p.locator('canvas.pet-sample').first().waitFor({state:'visible'});
    const samples=await p.locator('canvas.pet-sample').evaluateAll(list=>list.map(c=>
      c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3 && v>0)));
    assert.deepEqual(samples,[true,true]);
    await shot('adopt');
    await pick('.choice','草灵');
    await steps();
    await pick('.modebar','回营');
    await steps(20);
    const home=await shot('return');
    assert.equal(home.gold,start.gold-26);
    assert.equal(home.roster[0].id,'sprig');
    await pick('.modebar','伙伴');
    await tap(p.locator('[data-page=book]:visible').first());
    const skills=p.locator('.field-skills:visible');
    await skills.waitFor({state:'visible'});
    assert.match(await skills.innerText(),/当前招式/);
    // Introductory hints are printed on pale paper, unlike the navigation.
    assert.ok(await skills.locator('small').first().evaluate(el=>
      getComputedStyle(el).color===getComputedStyle(el.closest('.details')).color));
    await shot('book');
    await tap(p.locator('button.leave:visible').first());
    await steps(6);
    await pick('.modebar','俯视');
    await steps(8);
    await shot('overhead');
    await choosePost('post5');
    await shot('build');
    await pick('.choice','拒马');
    await steps();
    const fort=await shot('wall');
    assert.deepEqual(fort.towers,['barricade']);
    await choosePost('post5');
    await shot('upgrade');
    await tap(p.locator('.choice [data-skip]'));
    await steps();
    const [x,y]=await p.evaluate(()=>__act.view.project([-5,__act.level.groundAt(-5,-7.5),-7.5]));
    if(touch)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
    await pick('.choice','霜冻阵');
    await steps();
    assert.deepEqual((await shot('adjacent')).towers,['barricade','tar']);
  }
  assert.deepEqual(checks.errors,[]);
  checks.passed=true;
}catch(e){
  const p=browser.contexts()[0]?.pages()[0];
  if(p && !p.isClosed()) await p.screenshot({path:path.join(out,device+'-error.jpg')}).catch(()=>{});
  throw e;
}finally{
  await fs.writeFile(path.join(out,device+'.json'),JSON.stringify(checks,null,2));
  await browser.close();
}
