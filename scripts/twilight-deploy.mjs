// Run against a local build with twilight.json. Drive only visible controls.
// The trace exposes projection and simulation state for read-only assertions.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';

const {chromium}=createRequire(import.meta.url)('playwright');
const [base,out,mode='desk']=process.argv.slice(2);
const url=new URL(base);
assert.ok(['127.0.0.1','localhost'].includes(url.hostname) && out);
url.searchParams.set('level','twilight');
url.searchParams.set('trace','cues');
url.searchParams.set('detail','low');
const sizes={desk:[1080,660],phone:[390,844],landscape:[844,390],small:[320,640]};
const [width,height]=sizes[mode],touch=mode!=='desk';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:.8});
const errors=[];
p.on('pageerror',err=>errors.push(err.message));
p.setDefaultTimeout(30000);
const wait=q=>p.waitForFunction(q);
const tap=o=>touch?o.tap():o.click();
const press=(container,n)=>tap(p.locator(container+' button:visible').filter({hasText:n}).first());
const stage=n=>press('.war-table',n), field=n=>press('.command-field',n), strip=n=>press('.war-strip',n);
const shot=name=>p.screenshot({path:path.join(out,name+'.jpg'),quality:91});
const point=([x,y])=>touch?p.touchscreen.tap(x,y):p.mouse.click(x,y);
const ground=(x,z)=>p.evaluate(([x,z])=>__act.view.project([x,__act.level.groundAt(x,z),z]),[x,z]);
const count=()=>p.locator('.field-flag:visible').count();
const scene=()=>p.evaluate(()=>{
  const a=__act,m=a.modes.battle;
  return {day:a.level.cycle,gold:a.world.state.wallet.gold,units:m.live().length,
    clock:a.cb.time,field:!!document.querySelector('.command-field'),plan:m.plan?.teams.length};
});
async function drag(from,[x,y]){
  const r=await p.locator(from).first().boundingBox();
  const a=r.x+r.width/2,b=r.y+r.height/2;
  if(!touch){
    await p.mouse.move(a,b);await p.mouse.down();await p.mouse.move(x,y,{steps:6});await p.mouse.up();
    return;
  }
  const c=await p.context().newCDPSession(p);
  const send=(type,pts=[])=>c.send('Input.dispatchTouchEvent',{type,touchPoints:pts});
  await send('touchStart',[{x:a,y:b}]);
  for(let i=1;i<=6;i++)await send('touchMove',[{x:a+(x-a)*i/6,y:b+(y-b)*i/6}]);
  await send('touchEnd');
  await c.detach();
}
try{
  await p.goto(url.href);
  await wait(()=>window.__act?.steps>12 && !document.querySelector('#curtain.on'));
  const home=await scene();
  // The rehearsal lives at the campfire, not in the row of main buttons.
  assert.equal(await p.locator('.modebar button:visible').filter({hasText:'演练'}).count(),0);
  await p.evaluate(()=>{
    const a=__act,[x,z]=a.level.line.guard.at,y=a.level.groundAt(x,z+3.1);
    a.ch.teleport([x,y+.1,z+3.1],Math.PI);a.cam.yaw=Math.PI;
  });
  await p.waitForFunction(()=>/整备营火/.test(document.body.innerText));
  if(touch)await tap(p.locator('.touch-btn.talk'));else await p.keyboard.press('KeyF');
  await shot('campfire');
  await press('.hud.choice','沙盘演练');
  await stage('初燃');await stage('围城');await shot('stages');await stage('进攻布阵');
  await wait(()=>document.querySelector('.field-flag')?.style.transform);
  assert.equal(await p.locator('dialog[open]').count(),0);
  const before=await scene();
  assert.equal(before.units,0);
  assert.equal(before.plan,1);
  await shot('plan');
  const fits=await p.locator('.command-field button').evaluateAll(buttons=>buttons.every(b=>{
    const r=b.getBoundingClientRect();
    return r.x>=-1 && r.y>=-1 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1;
  }));
  assert.ok(fits,'controls must fit in the playable viewport');
  const rider=()=>p.evaluate(()=>{
    const b=__act.modes.battle,rows=b.layout().flatMap(d=>d.rows);
    return rows.find(r=>r.f.squadRole==='rider').at.map(v=>+v.toFixed(2));
  });
  const flag=await p.evaluate(()=>__act.modes.battle.plan.teams[0].lane.path[0]);
  const stood=await rider(),beside=await ground(flag[0]+6.5,flag[1]-3);
  // Nudging one kind of soldier is a move inside the team, by drag or by tap.
  await drag('.unit-card[data-role=rider]',beside);
  assert.equal(await count(),1);
  const moved=await rider();
  assert.ok(Math.hypot(moved[0]-stood[0],moved[2]-stood[2])>2,stood+' '+moved);
  assert.match(await p.locator('.field-hint').innerText(),/仍在第 1 队/);
  await shot('nudge');
  const undo=()=>tap(p.getByLabel('撤销上一步'));
  await undo();
  assert.deepEqual(await rider(),stood);
  await tap(p.locator('.unit-card[data-role=rider]'));
  await p.waitForFunction(()=>document.querySelector('.unit-card.lifted'));
  await shot('lifted');
  await point(beside);
  assert.equal(await count(),1);
  assert.deepEqual(await rider(),moved);
  await undo();
  // Leaving the team takes the button.
  await tap(p.locator('.unit-card[data-role=rider]'));
  await field('分队');
  await point(await ground(-9,38));
  await p.waitForFunction(()=>document.querySelectorAll('.field-flag').length===2);
  await wait(()=>document.querySelectorAll('.field-flag')[1]?.style.transform);
  assert.equal(await p.locator('.unit-card.lifted').count(),0);
  await shot('detach');
  await point(await ground(-7,20));
  assert.ok(await p.evaluate(()=>__act.modes.battle.plan.teams[1].via),await p.locator('.field-hint').innerText());
  await shot('split');
  await undo();await undo();
  assert.deepEqual(await scene(),before);
  await field('横阵');
  await tap(p.locator('.unit-card[data-role=battery]'));
  await point(await p.evaluate(()=>__act.view.project(__act.modes.battle.orders.guard.at)));
  assert.ok(await p.evaluate(()=>__act.modes.battle.plan.teams[0].order==='press'),await p.locator('.field-hint').innerText());
  await shot('aim');
  assert.equal((await scene()).clock,before.clock);
  await field('出击');
  await wait(()=>__act.modes.battle.controlled?.squadRole==='battery');
  await shot('manual');
  await strip('换人');
  await wait(()=>document.querySelector('.field-marks')?.width===Math.round(innerWidth*Math.min(devicePixelRatio,2)));
  await shot('troops');
  await field('看主角');
  await wait(()=>__act.modes.battle.focus===__act.cb.hero);
  await strip('军令');await field('坚守');await field('下令');
  await wait(()=>!document.querySelector('.command-field'));
  assert.ok(await p.evaluate(()=>__act.modes.battle.live().some(f=>__act.modes.battle.orders.get(f)?.kind==='hold')));
  assert.equal(await p.getByText('更多',{exact:true}).count(),0);
  // Once the fight is on, a kind of soldier can still be sent to a new spot.
  await strip('军令');
  const target=await p.evaluate(()=>{const f=__act.modes.battle.live()[0];return [f.ch.feet[0]+5,f.ch.feet[2]-3];});
  await point(await ground(...target));
  await field('移到此处');await shot('regroup');await field('下令');
  await wait(()=>!document.querySelector('.command-field'));
  assert.ok(await p.evaluate(()=>__act.modes.battle.live().some(f=>__act.modes.battle.orders.get(f)?.kind==='hold')));
  // Soldiers fall one after another. The next line-up is drawn with their
  // bodies while the clock stands still, and every one must be on its feet.
  const slay=keep=>p.evaluate(keep=>{
    const a=__act;
    for(const f of a.modes.battle.live().slice(keep)){
      const {feet,yaw}=f.ch;f.hp=.01;f.shieldT=9;
      a.cb.strike(f.id,{dmg:99},[feet[0]-Math.sin(yaw)*2,feet[1]+1,feet[2]-Math.cos(yaw)*2],'drill');
    }
  },keep);
  const lying=()=>p.evaluate(()=>{
    const meshes=o=>{let n=0;o.traverse(x=>{if(x.isMesh)n++;});return n;};
    return __act.view.scene.children.filter(c=>c.visible && !c.isMesh && !c.isLine && !c.isSprite && c.children.length).filter(c=>{
      const all=meshes(c);
      let down=false;
      if(all>2 && all<200)c.traverse(o=>{down||=o!==c && Math.abs(o.rotation.z)>.9 && meshes(o)>=all*.6;});
      return down;
    }).length;
  });
  await slay(1);
  await p.waitForTimeout(1300);
  assert.ok(await lying()>0,'要先真的有人倒下');
  await slay(0);
  await wait(()=>document.querySelector('.field-flag')?.style.transform);
  assert.equal(await lying(),0);
  await field('‹ 选关');await stage('进攻布阵');
  await wait(()=>document.querySelector('.field-flag')?.style.transform);
  await p.waitForTimeout(300);
  assert.equal(await lying(),0);
  await shot('standing');
  await field('观战');
  await strip('退出演练');
  await wait(()=>!__act.modes.battle.exercise);
  const after=await scene();
  assert.equal(after.day,home.day);assert.equal(after.gold,home.gold);
  assert.deepEqual(errors,[]);
  console.log(mode,'营火进沙盘、队内挪位、分队、绕行、撤回、变阵、接手弩车、旁观、下令和退出均通过');
}catch(e){
  console.error(errors);
  await shot('error');
  throw e;
}finally{await browser.close();}
