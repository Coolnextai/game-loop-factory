import { createShop } from '../../../src/act/shop.js';
import { arms,clamp,distance,items,recipes,levelOf,species,yawTo } from '../catalog.js';
import { earn } from '../company.js';
import { station,facilities,townsfolk,patrols,prices,startGold,travelKit,rates,errand,bounty,extraShield,daylight,cargo,equipment,towerCost,voyage } from './book.js';
import { newPatrols } from './wilds.js';
import { notices, turnToward } from '../../../src/act/attention.js';

export function beginPort(s){
  Object.assign(s.hero,{x:-1.68,z:35.3,yaw:0});
  Object.assign(s.pets[0],{x:.13,z:35.29,yaw:-.2});
  s.wallet={gold:startGold};
  for(const [item,n] of Object.entries(travelKit))s.bag.push({item,n});
  s.port={remaining:daylight(1),supply:'local',fences:{},meals:0,
    raiders:newPatrols(1),people:townsfolk.map(({id,x,z})=>({id,x,z,yaw:Math.PI,speed:0})),
    contracts:0,losses:0,plan:'buy',hunt:0};
  syncPort(s);
  s.next={type:'brief'};
  return s;
}
export function syncPort(s){
  for(const actor of [s.hero,...s.pets,...s.wild,...s.port.raiders,...(s.night?.foes||[])])
    actor.inPort=s.port.supply;
}
export function chooseStart(g,route){
  if(g.menu?.type!=='brief'||!['buy','mine','free'].includes(route))return false;
  g.close();g.s.port.plan=route;
  return true;
}
export function portValid(s){
  const p=s.port;
  return s.activeTrip==='harbor'&&p&&Number.isFinite(p.remaining)&&p.remaining>=0&&p.remaining<=daylight(s.days)
    &&Number.isInteger(s.days)&&Number.isInteger(s.nights)&&s.nights>=0&&s.days===1+s.nights+p.losses
    &&Number.isInteger(s.wallet?.gold)&&s.wallet.gold>=0&&Array.isArray(p.raiders)
    &&p.raiders.every(f=>patrols[f.i]&&Number.isFinite(f.x)&&Number.isFinite(f.z)&&f.hp>=0&&f.hp<=f.max)
    &&Array.isArray(p.people)&&p.people.length===townsfolk.length
    &&['mine','buy','free'].includes(p.plan)
    &&(!s.night||s.night.n===s.nights+1&&Array.isArray(s.night.rocks)&&Array.isArray(s.night.schedule)&&s.night.towerHits)
    &&Object.entries(s.store).every(([id,n])=>items.has(id)&&Number.isInteger(n)&&n>=0)
    &&townsfolk.every(t=>p.people?.some(q=>q.id===t.id&&Number.isFinite(q.x)&&Number.isFinite(q.z)))
    &&['local','late','docked'].includes(p.supply)&&p.fences
    &&Object.keys(p.fences).every(id=>Object.hasOwn(arms,id))
    &&Object.entries(s.bolts).every(([id,n])=>Object.hasOwn(arms,id)&&[1,2,3].includes(n));
}
export function portPlaces(g){
  const people=g.s.port.people.map(q=>({...station(q.id),...q}));
  return [...people,...facilities];
}
export function tendTown(g,dt){
  const {port,time,night}=g.s;
  for(const [i,q] of port.people.entries()){
    const t=station(q.id);
    // Walk to a fixed work spot and stay there for a while. Chasing a
    // moving sine target made a resting actor reverse direction every frame.
    const d=distance(g.hero,q);
    const looking=notices(q,dt,night?Infinity:d);
    const side=Math.floor((time+i*2.7)/5)%2?1:-1;
    const dx=t.x+(night?0:side*.56)-q.x,dz=t.z+(night?-.3:0)-q.z;
    const left=Math.hypot(dx,dz);
    let aim=night?0:i===0?2.68:i===3?-2:Math.PI;
    q.speed=0;
    if(looking)aim=d<.08?q.yaw:yawTo(q,g.hero);
    else if(left>.03&&dt>0){
      aim=Math.atan2(dx,-dz);
      if(Math.cos(aim-q.yaw)>.55){
        q.speed=Math.min(.72,left/dt);
        q.x+=dx*q.speed*dt/left;q.z+=dz*q.speed*dt/left;
      }
    }
    q.yaw=turnToward(q.yaw,aim,5*dt);
  }
}
export function nearPlace(g,id){
  const o=g.s.port?.people.find(p=>p.id===id)||station(id);
  return !!g.s.port&&!g.s.night&&o&&distance(g.hero,o)<3.66;
}
export const atBox=g=>nearPlace(g,'locker')||nearPlace(g,'lockerEast');
export const atBench=g=>nearPlace(g,'bench')||nearPlace(g,'smith');
export const portRecipes={...equipment,...recipes,
  mill:{...recipes.mill,info:'修好风车带动锯木，每天早上仓箱多 2 根松木，还能拿到渡风披肩。'},
  tree:{...recipes.tree,info:'带星角鹿到北峰取种。树下过夜，照料过或出过力的伙伴多得 2 经验。'},
};

// The same bag, wallet and kept stock that the runtime's merchant uses.
// A purchase never triggers a restock, even if the page is reloaded.
export function market(g){
  const s=g.s,p=s.port;
  const stock=Object.entries(cargo(p)).map(([item,n])=>({item,n}));
  return createShop({keep:true,person:{...station('vendor'),shop:{stock,...rates(p)}},
    world:{items,state:s,bag:g.bag,kept:()=>p,period:()=>s.days,emit:()=>{}}});
}
export function trade(g,mode,id){
  if(!nearPlace(g,'vendor')||!prices[id]||!['buy','sell'].includes(mode))return g.say('先到麦叔的摊位。');
  const shop=market(g),buying=mode==='buy',amount=buying?shop.buyPrice(id):shop.sellPrice(id);
  const why=shop[mode](id);
  if(why)return g.say(why);
  g.record((buying?'买入':'卖出')+items.get(id).name+' · '+(buying?'−':'+')+amount+' 金');
  g.fx('pickup',g.hero,'');
  return true;
}
export function deliver(g){
  const s=g.s,p=s.port;
  if(!nearPlace(g,'cook'))return g.say('请把食材带到禾婶的灶边。');
  if(p.meals===s.days)return g.say('今天的岗哨已经吃过了。');
  const job=errand(s.days);
  if(!g.spend(job.need,true))return false;
  p.meals=s.days;p.contracts++;s.wallet.gold+=bounty;
  g.fx('love',station('cook'),'');
  g.record(job.meal+'送上岗 · +'+bounty+' 金，今晚灯火上限 +'+extraShield);
  return true;
}
export function hasMeal(s){return s.port.meals===s.days;}
export function lampLife(s){return 110+(s.built.fort?50:0)+(s.port&&hasMeal(s)?extraShield:0);}
export function placeDefence(g,id,type){
  const s=g.s,p=s.port,spot=arms[id];
  if(!p||s.night||!spot||distance(g.hero,spot)>3.7)return g.say('白天到岔口才能施工。');
  const level=s.bolts[id]||0;
  if(type==='fence'){
    if(p.fences[id])return g.say('这边的木障已竖好。');
    if(!g.spend({fence:1}))return false;
    p.fences[id]=true;
  }else if(type==='tower'){
    if(level>=3)return g.say('弩台已满级。');
    if(level===2&&s.nights<2)return g.say('先接回第二艘船，阿砧需要船上的精铁。');
    if(!g.spend(towerCost[level+1]))return false;
    s.bolts[id]=level+1;
  }else if(type==='move'&&level===1){
    if(!g.bag.give('kit',1))return g.say('先为弩机腾出一格。');
    delete s.bolts[id];
  }else return false;
  g.close();g.stop();
  g.fx('level',spot,'');
  g.record(spot.name+(type==='fence'?'竖起木障 · 仅今夜':type==='move'?'收回弩机，可换路安装':'建成 '+s.bolts[id]+' 级弩台'));
  return true;
}

export function atDawn(g){
  const s=g.s,p=s.port,r=s.last;
  const ship=voyage(r.n);
  // Called once, at the night -> dawn transition. Viewing or re-opening
  // the report never grants a second reward, market refresh or day.
  r.day=s.days;r.gold=r.held?ship.gold:r.health===0?Math.max(0,3-s.wallet.gold):0;
  r.meal=hasMeal(s);r.fences={...p.fences};
  r.levels={...s.bolts};
  p.supply=r.held?'docked':'late';
  if(!r.held)p.losses++;
  s.wallet.gold+=r.gold;
  const gifts=r.cargo={};
  if(r.held)gifts[ship.gift]=1;
  if(s.built.mill)gifts.wood=2;
  for(const [id,n] of Object.entries(gifts))s.store[id]=(s.store[id]||0)+n;
  s.days++;
  p.remaining=daylight(s.days);
  p.fences={};p.raiders=newPatrols(s.nights+1);p.plan='buy';
  p.hunt=0;syncPort(s);
  for(const a of s.pets){
    if(s.built.tree&&(a.fed||a.cared||a.hits))earn(g,a,2);
    a.hp=levelOf(a).hpMax;a.down=0;a.fed=false;a.cared=false;a.hits=0;a.cooldown=0;
  }
  for(const key of Object.keys(s.harvest))if(s.harvest[key]>0)delete s.harvest[key];
  Object.assign(g.hero,{hp:100,x:-1.68,z:35.3,stamina:g.stats.max,yaw:0,stun:0,air:0,vy:0,roll:0,busy:0,cooldown:0,wet:false});
  g.stop();g.focus=null;
  // r.n is a voyage number. After a failed attempt it can no longer
  // identify the calendar night. Only this transition writes a log entry.
  const result=r.held?'靠港，商铺补货':r.health?'未靠岸，守卫撤离':'未靠岸，信号灯熄灭';
  g.record('第 '+r.day+' 夜 · '+ship.name+result+' · 灯火 '+r.health+'/'+r.max+(r.gold?' · +'+r.gold+' 金':''));
}
export function assignment(g,id){
  const pet=g.s.pets.find(p=>p.order===id);
  return pet?species[pet.id].nick+(pet.down?'休养':distance(pet,arms[id])>3?'赶来中':'驻守'):'';
}
export function lineStatus(g,id){
  const s=g.s;
  return [s.bolts[id]?s.bolts[id]+' 级弩':'',s.port.fences[id]?'木障':'',assignment(g,id)].filter(Boolean).join(' · ')||'空岗';
}
