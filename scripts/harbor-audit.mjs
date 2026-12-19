// node scripts/harbor-audit.mjs path/to/harbor-runs.json
// Compare choices on identical saves. Walk through the world and pay for
// supplies. No teleporting, editing inventory, forcing outcomes or setting
// the clock. Real-page input is covered separately in harbor-check.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Expedition } from '../platform/isle/expedition.js';
import { levelOf, distance, camp } from '../platform/isle/catalog.js';
import { chooseStart, deliver, placeDefence, market, trade } from '../platform/isle/port/town.js';
import { forecast, strength } from '../platform/isle/port/waves.js';
import { daylight, voyage } from '../platform/isle/port/book.js';
import { islePage } from './isle-build.mjs';

const tick=1/60;
const round=x=>Math.round(x*100)/100;
export const resume=raw=>new Expedition('harbor',raw);
export function begin(route='buy'){
  const g=resume();
  assert.equal(g.menu.type,'brief');
  assert.ok(chooseStart(g,route));
  return g;
}
export function pass(g,seconds,attack=false){
  for(let i=0;i<Math.round(seconds*60);i++)g.step(tick,{attack});
}
export function walk(g,id,attack=false){
  const goal=g.trackable.find(o=>o.id===id);
  assert.ok(goal,'missing '+id);
  g.navigate(goal);
  for(let i=0;i<2400&&g.destination;i++)g.step(tick,{attack});
  assert.ok(!g.destination&&distance(g.hero,goal)<3.65,'blocked on the way to '+id);
}
export function use(g,id,attack=false){
  walk(g,id,attack);
  assert.equal(g.current().select?.id,id,'arrival prompt for '+id);
  g.interact();
  pass(g,.7,attack);
}
function sell(g,...goods){
  use(g,'vendor');
  for(const id of goods)assert.ok(trade(g,'sell',id),g.msg?.text);
}
function take(g,...goods){
  use(g,'locker');
  for(const id of goods)assert.ok(g.transfer(id,true));
}
function fence(g,id){
  use(g,id);assert.ok(placeDefence(g,id,'fence'));
}
function buy(g,...goods){
  use(g,'vendor');
  for(const id of goods)assert.ok(trade(g,'buy',id),g.msg?.text);
}
function craft(g,...goods){
  use(g,'bench');
  for(const id of goods)assert.ok(g.craft(id),g.msg?.text);
}
function gather(g,...targets){
  for(const id of targets){
    use(g,id);
    assert.ok(g.gone(g.world.find(o=>o.id===id)));
  }
}
function build(g,id){
  use(g,id);
  assert.ok(g.buildPost(id),g.msg?.text);
}
const stock=g=>Object.fromEntries(market(g).stock().map(({item,n})=>[item,n]));
function morning(g){
  const s=g.s;
  return {day:s.days,ship:voyage(s.nights+1).name,supply:s.port.supply,gold:s.wallet.gold,
    ore:stock(g).ore||0,stored:{...s.store},posts:{...s.bolts},next:g.task().target.id};
}
function goods(g){
  const {hero,s}=g;
  return {seconds:round(s.time),hp:hero.hp,gold:s.wallet.gold,wood:g.bag.count('wood'),
    ore:g.bag.count('ore'),star:g.bag.count('star'),hunts:s.port.hunt};
}

export function provision(route,attack=false){
  const g=begin(route);
  const target=g.task().target.id;
  const start=goods(g);
  use(g,target,attack);
  if(route==='buy')assert.ok(trade(g,'buy','ore'));
  const atSite=goods(g);
  assert.equal(g.task().target.id,'bench');
  walk(g,'bench',attack);
  return {route,attack,target,start,atSite,back:goods(g)};
}
function town(){
  let g=begin('free');
  buy(g,'ore');
  const paid=goods(g);
  assert.ok(trade(g,'sell','berry'));
  g=resume(g.save());
  const sold={...goods(g),berries:g.bag.count('berry'),left:stock(g).ore};
  use(g,'locker');
  const load=g.stats.load;
  for(const id of ['wood','ore'])assert.ok(g.transfer(id,false,true));
  const stored={load:g.stats.load,store:{...g.s.store}};
  g=resume(g.save());
  use(g,'lockerEast');
  assert.ok(g.transfer('wood',true));
  use(g,'smith');
  assert.ok(g.craft('kit'));
  const forged={store:{...g.s.store},kits:g.bag.count('kit'),wood:g.bag.count('wood'),ore:g.bag.count('ore')};
  gather(g,'fish0');
  use(g,'cook');
  const before=g.s.wallet.gold;
  assert.ok(deliver(g));
  const meal={before,after:g.s.wallet.gold,fish:g.bag.count('fish')};
  build(g,'west');use(g,'pilot');
  assert.ok(g.start());
  meal.lamp=g.s.night.max;
  return {paid,sold,load,stored,forged,meal};
}
export function kitSave(){
  const g=begin();
  buy(g,'ore');
  craft(g,'kit');
  return g.save();
}
// Visit both forks in the same order, even if leaving both empty. Enter
// the night from the same place with the same money, party and weapon.
export function prepare(raw,tower){
  const g=resume(raw);
  for(const id of ['east','west']){
    use(g,id);
    if(id===tower)assert.ok(g.buildPost(id));
  }
  use(g,'camp');
  return g;
}
export function night(g,{attack=true,move}={}){
  assert.ok(g.start());
  const fighter={weapon:g.hero.slots.weapon,attack:g.stats.attack,armor:g.stats.armor};
  if(move)walk(g,move);
  for(let k=0;k<7200&&g.s.night;k++)g.step(tick,{attack});
  assert.equal(g.menu?.type,'end','battle must terminate');
  const r=g.s.last;
  return {...fighter,win:r.held,seconds:r.secs,lamp:r.health,max:r.max,hits:r.hits,pet:r.pets.pup||0,
    turrets:r.towerHits,leaks:r.leaks,stone:r.stones};
}
function branches(){
  const raw=kitSave(),tests=[];
  let failed;
  for(const [tower,order,move] of [
    [null,'follow'],['east','follow'],['west','follow'],
    ['west','west'],['east','follow','west'],
  ]){
    const g=prepare(raw,tower);
    if(order!=='follow')g.command('pup',order);
    const start={x:round(g.hero.x),z:round(g.hero.z),gold:g.s.wallet.gold,time:round(g.s.time),distance:round(distance(g.hero,camp))};
    const battle=night(g,{move});
    tests.push({tower,order,move:move||'lamp',start,...battle,morning:morning(g)});
    if(!move&&tower==='east')failed=g.save();
  }
  const retry=resume(failed);
  retry.close();
  use(retry,'east');
  assert.ok(placeDefence(retry,'east','move'));
  build(retry,'west');
  use(retry,'camp');
  return {tests,retry:{battle:night(retry),morning:morning(retry)}};
}

function prepareDay(g,day){
  if(day===2){
    assert.ok(g.wear('medal'));
    buy(g,'ore','ore');craft(g,'kit');build(g,'east');
  }else if(day===3||day===4){
    gather(g,'ore7','wood10');build(g,day===3?'west':'east');
  }else if(day===5){
    take(g,'star','ore');
    gather(g,'ore7');build(g,'west');
  }else if(day===6){
    gather(g,'ore7');buy(g,'star','ore');build(g,'east');
  }else if(day===7){
    gather(g,'ore7','wood10','wood0');craft(g,'fort','forge');assert.ok(g.wear('coat'));
  }else if(day===8){
    gather(g,'ore7','wood10','wood0');buy(g,'ore','ore');craft(g,'mill');
  }else if(day===9){
    craft(g,'fence');fence(g,'west');
  }else if(day===10){
    gather(g,'fish0');use(g,'cook');assert.ok(deliver(g));
  }
}
// The second route uses the same first two nights. Starting on day
// three, spend the rewards and sell cargo instead of harvesting.
function stayInTown(g,day){
  if(day===3){
    sell(g,'berry');buy(g,'wood','wood','ore');take(g,'ore');build(g,'west');
  }else if(day===4){
    take(g,'soup');sell(g,'soup');buy(g,'wood','wood','ore','ore');build(g,'east');
  }else if(day===5){
    take(g,'star');sell(g,'berry');buy(g,'ore','ore','ore');build(g,'west');
  }else if(day===6){
    take(g,'soup','ore');sell(g,'soup','berry');buy(g,'ore','ore','star');build(g,'east');
  }else if(day===7){
    buy(g,'wood','wood','fish');use(g,'cook');assert.ok(deliver(g));craft(g,'fort');
  }else if(day===8){
    buy(g,'wood','wood','ore','ore');craft(g,'forge');assert.ok(g.wear('coat'));
  }else if(day===9){
    buy(g,'wood','wood','wood','wood');craft(g,'fence','fence');fence(g,'west');fence(g,'east');
  }else if(day===10){
    buy(g,'fish','fish','wood','wood');use(g,'cook');assert.ok(deliver(g));
    craft(g,'fence');fence(g,'east');
  }
}
// Walking back from the kitchen can leave the hero on one side of
// the lamp. Compare holding that position with closing the last metre.
// Record both outcomes without making one particular loss a design rule.
function fromKitchen(raw){
  const onFoot=resume(raw);
  use(onFoot,'cook');use(onFoot,'camp');
  const near=resume(onFoot.save());
  return {
    start:[round(onFoot.hero.x),round(onFoot.hero.z)],
    hold:night(onFoot),closer:night(near,{move:'camp'}),
  };
}
export function campaign({attack=true,upgrade=true,shopping=false}={}){
  let g=prepare(kitSave(),'west');
  const rows=[];
  for(let d=1;d<=10;d++){
    let viaKitchen;
    if(d>1){
      g=resume(g.save());
      assert.equal(g.menu.type,'end');
      g.close();
      if(shopping&&d>2)stayInTown(g,d);
      else if(upgrade||d===2)prepareDay(g,d);
      if(shopping&&d===7)viaKitchen=fromKitchen(g.save());
      use(g,'camp');
    }
    const s=g.s,n=s.nights+1,{ship,schedule}=forecast(n);
    const pressure=schedule.reduce((hp,f)=>hp+strength(n,f.big,f.siege),0);
    const setup={day:d,ship:ship.name,foes:schedule.length,enemyHP:pressure,
      secondsUsed:round(daylight(d)-s.port.remaining),goldLeft:s.wallet.gold,
      start:[round(g.hero.x),round(g.hero.z)],hp:g.hero.hp,harvests:s.jobs,mill:!!s.built.mill,
      posts:[s.bolts.west||0,s.bolts.east||0]};
    if(viaKitchen)setup.viaKitchen=viaKitchen;
    const result=night(g,{attack});
    rows.push({...setup,...result,petLevel:levelOf(s.pets[0]).level,gold:s.wallet.gold,cargo:s.last.cargo});
    if(!result.win)break;
  }
  return rows;
}
export function recordRuns(){
  return {
    supply:[provision('buy'),provision('mine'),provision('mine',true)],town:town(),
    battles:branches(),nights:campaign(),shopping:campaign({shopping:true}),
    idle:campaign({attack:false}),basic:campaign({upgrade:false}),
  };
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const out=process.argv[2];
  assert.ok(out,'请提供记录文件路径');
  const {version}=await islePage(),runs=recordRuns();
  await fs.writeFile(out,JSON.stringify({work:'风栖岛·灯港守夜',version,...runs},null,2)+'\n');
  console.log(version,runs.nights.map(r=>r.lamp).join(' → '),out);
}
