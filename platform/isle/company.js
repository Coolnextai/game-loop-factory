import { species, items, camp, arms, clamp, distance, yawTo, levelOf } from './catalog.js';
import { habitats, inside } from './island.js';
import { walkTo } from './travel.js';
import { lanes } from './port/waves.js';

export const orders = { follow:'跟随', home:'营地休息', stay:'原地等候', courier:'运送中', west:'驻守西岔口', east:'驻守东岔口' };
export const moods = { roam:'觅食', flee:'受惊', watch:'在观察你', bait:'闻到了香味', calm:'愿意亲近', bond:'正在靠近' };
export function newPet(id,p,order='follow') {
  return {id, x:p.x,z:p.z,yaw:p.yaw||0,order,hp:species[id].hp,xp:0, carried:{},seen:0,down:0,
    cooldown:0,hits:0,runs:0,cared:false,joy:0,speed:0};
}
export function wilds() {
  return habitats.map((p,i)=>({...p, yaw:2+i, state:'roam', phase:i*2.7, fear:0, clock:0, speed:0, spotted:false, studied:false }));
}
export const mood = (p,hero)=> p.down>0?'休养中':p.order==='follow'?(distance(p,hero)<7?'在身边':'正赶来'):orders[p.order];
export const close = (p,h) => !!p && distance(p,h)<3.5;
export function earn(g,p,n) {
  const old=levelOf(p);
  p.xp+=n;
  const now=levelOf(p);
  if(now.level!==old.level) {
    p.hp+=now.hpMax-old.hpMax;
    p.joy=1;
    g.fx('level',p,now.name+' · '+now.level+' 级');
    g.s.log.unshift(now.name+' 达到 '+now.level+' 级，生命上限 '+now.hpMax+'，攻击 '+now.damage);
  }
}
export function order(g,id,action) {
  const p=g.s.pets.find(a=>a.id===id), h=g.hero;
  if(!p)return g.say('还没有结识这位伙伴。');
  if(p.down>0)return g.say('它正在休养，可以靠近后喂食。');
  if(p.order==='courier')return g.say('它正带着材料回营，抵达后会来找你。');
  const data=species[id];
  if(action==='pet'){
    if(!close(p,h))return g.say('走到它身边才摸得到。');
    p.joy=1.7; p.yaw=yawTo(p,h);
    h.busy=.7;h.pose='pet';h.yaw=yawTo(h,p);
    const once=!p.cared;
    if(once){earn(g,p,1);p.cared=true;}
    g.fx('love',p,'');
    return g.say(data.nick+'蹭了蹭你的手'+(once?'  ·  经验 +1':''));
  }
  if(action==='courier'){
    if(g.s.night||p.order!=='follow'||!close(p,h)||id!=='pup')return g.say('白天请走近正在随行的雾奔犬。');
    for(const k of ['wood','ore','star']) {
      const n=g.bag.count(k);
      if(n&&g.bag.take(k,n))p.carried[k]=n;
    }
    if(!Object.keys(p.carried).length)return g.say('你还没有采到松木、蓝晶或星砂。');
    p.order='courier';g.fx('note',p,'送回营地');
    return g.say('小岚带上材料出发了。送达后会自己回来。');
  }
  if(action==='stay'){
    p.order='stay';p.wait={x:p.x,z:p.z};
  }else if(action==='home'){
    p.order='home';
  }else if(action==='follow'||arms[action]){
    if(!g.s.port&&arms[action]&&g.s.bolts[action])return g.say('这处岗哨已经有弩台。');
    const occupant=g.s.pets.find(other=>other!==p && other.order===action);
    if(occupant&&arms[action])return g.say(species[occupant.id].name+'已经在这里驻守。');
    if(action==='follow'){
      const old=g.active;
      if(old&&old!==p)old.order='home';
    }
    p.order=action;
  }else return;
  p.cooldown=.1;g.fx('call',h,'');
  g.say(data.nick+' · '+(action==='follow'?'听见了，正在向你靠近':orders[action]));
}
export function companyStep(g,dt) {
  const h=g.hero;
  for(const [idx,p] of g.s.pets.entries()) {
    p.joy=Math.max(0,p.joy-dt);p.cooldown=Math.max(0,p.cooldown-dt);
    if(p.down>0) {
      p.speed=0;p.down=Math.max(0,p.down-dt);
      if(!p.down){p.hp=Math.ceil(levelOf(p).hpMax*.55);g.fx('level',p,'重新站起');}
      continue;
    }
    const base=species[p.id];
    if(p.order==='courier'&&distance(p,camp)<2.7) {
      for(const [k,n] of Object.entries(p.carried))g.s.store[k]=(g.s.store[k]||0)+n;
      p.carried={};p.order=g.active?'home':'follow';
      p.runs++;earn(g,p,3);
      g.record('小岚送达营地 · 材料已入库');
    }
    let goal=(g.s.port?lanes:arms)[p.order],stop=.3;
    if(p.order==='stay')goal=p.wait;
    if(p.order==='courier')goal=camp;
    if(p.order==='home'){
      goal={x:camp.x+3+idx*1.3,z:camp.z-2+idx%2*1.5};
      if(distance(p,goal)<2)p.hp=Math.min(levelOf(p).hpMax,p.hp+dt*1.4);
    }
    if(!goal) {
      const side=p.id==='pup'?1.55:-1.55;
      goal={x:h.x+side*Math.cos(h.yaw)-.7*Math.sin(h.yaw), z:h.z+side*Math.sin(h.yaw)+.7*Math.cos(h.yaw)};
      stop=.72;
      if(!inside(goal.x,goal.z)){goal=h;stop=1.4;}
      if(!h.speed&&distance(p,h)<2.45&&distance(p,h)>.85){goal=p;}
    }
    if(p.joy>.45 && !g.s.night){p.speed=0;continue;}
    if((g.s.night||g.s.port&&p.order==='follow')&&g.guard(p,goal,dt))continue;
    const speed=base.speed+(distance(p,h)>12&&p.order==='follow'?1.15:0);
    walkTo(p,goal,speed,dt,g.s.built.bridge,stop);
    if(!p.speed&&distance(p,h)<4.5)p.yaw=yawTo(p,h);
  }
}
function flee(g,w,why) {
  const h=g.hero, angle=yawTo(h,w);
  let dx=Math.sin(angle),dz=-Math.cos(angle);
  if(!inside(w.x+dx*10,w.z+dz*10)){dx=-dx;dz=-dz;}
  w.goal={x:w.x+dx*10,z:w.z+dz*10};
  w.state='flee';w.clock=3.5;w.fear=1;w.bait=null;w.beats=0;
  g.fx('warn',w,'！');g.say(why);
}
export function abandon(g){
  const w=g.tempting;
  if(!w)return;
  flee(g,w,'你退开了，留下的食物无法取回。等它平静下来还可以再试。');
  g.stop();g.hero.crouch=false;
}
export function giveBait(g,id) {
  const w=g.choices().find(a=>a.id===id&&a.kind==='observe')?.o;
  if(!w)return g.say('现在还不能靠近它。');
  const {bait}=species[w.id];
  if(!g.bag.take(bait,1))return g.say('缺少'+items.get(bait).name+'，地图上可以找食物。');
  w.studied=true;w.state='bait';w.clock=23;w.fear=0;
  w.bait={x:g.hero.x,z:g.hero.z};w.eating=0;
  g.hero.pose='pet';g.hero.busy=.4;
  g.pin=null;g.destination=null;g.fx('love',w.bait,'');
  g.say('慢慢后退，离食物至少 4 米。别跑。');
  return true;
}
export function beat(w) {
  const width=w.beats===1?.27:.35,mid=w.beats===1?.37:.64;
  return {left:mid-width/2,right:mid+width/2,value:(1-Math.cos(w.phase*species[w.id].beat*3.25))/2};
}
export function touchWild(g,w) {
  if(!w||distance(g.hero,w)>3.5)return false;
  if(w.state==='calm'){
    w.state='bond';w.beats=0;w.phase=0;w.clock=17;
    g.hero.yaw=yawTo(g.hero,w);g.hero.crouch=true;
    g.say('在金色区域按两次，每次等光点进入。');return true;
  }
  if(w.state!=='bond'||w.phase<.2)return false;
  const b=beat(w);
  if(b.value<b.left||b.value>b.right){
    w.fails=(w.fails||0)+1;
    if(w.fails>=2)flee(g,w,'节拍错过了。它退到了林子里，等一会还能再试。');
    else {w.phase=0;g.say('别急，还能再试一次。');}
    return false;
  }
  if(++w.beats<2){w.phase=0;g.fx('love',w,'再一次');return true;}
  const friend=newPet(w.id,w,'stay');
  if(g.s.port)friend.inPort=g.s.port.supply;
  friend.wait={x:w.x,z:w.z};friend.joy=1.2;
  g.s.wild.splice(g.s.wild.indexOf(w),1);g.s.pets.push(friend);
  g.hero.crouch=false; g.pin=null;g.destination=null;
  g.fx('level',w,'');g.record('遇见了'+species[w.id].name+' · '+species[w.id].nick);
  g.open('join',w.id);
  return true;
}
export function wildStep(g,dt) {
  const h=g.hero;
  for(const w of g.s.wild){
    const kind=species[w.id],d=distance(h,w);
    w.phase+=dt;w.clock-=dt;
    if(d<16&&!w.spotted){w.spotted=true;g.fx('note',w,kind.name);}
    if(w.state==='flee'){
      walkTo(w,w.goal,kind.flee,dt,g.s.built.bridge,.5);
      if(w.clock<=0){w.state='roam';w.fear=.2;}
      continue;
    }
    if(w.state==='bait'){
      const back=distance(h,w.bait);
      if(back>14){flee(g,w,'离食物太远了。等它平静下来还可以再试。');continue;}
      if(w.clock<0){flee(g,w,'食物的香味散了。准备好再来吧。');continue;}
      if(h.running&&d<6&&w.clock<21){flee(g,w,'脚步太响了。等它安静后再来。');continue;}
      if(back>=4)walkTo(w,w.bait,3.35,dt,g.s.built.bridge,.65);
      else {w.speed=0;w.yaw=yawTo(w,w.bait);}
      if(back>=4&&distance(w,w.bait)<1.2)w.eating+=dt;
      if(w.eating>.85){
        w.state='calm';w.clock=25;w.fails=0;w.bait=null;
        g.fx('love',w,'');g.say('它接受了食物。靠近后轻触，别冲刺。');
      }
      continue;
    }
    if(w.state==='calm'||w.state==='bond'){
      w.yaw=yawTo(w,h);w.speed=0;
      if(w.clock<=0||d>14||h.running&&d<5)flee(g,w,'错过了亲近的机会。放慢脚步，可以再试。');
      else if(w.state==='bond'&&d>3.5)w.state='calm';
      continue;
    }
    const alert=kind.alert*(1-g.stats.quiet)*(h.crouch?.36:h.running?1.75:1);
    const facing=Math.cos(yawTo(w,h)-w.yaw)>.1;
    const near=d<alert*(facing?1:.68);
    w.fear=clamp(w.fear+dt*(near?(h.running?2.9:1.25):-.67),0,1);
    if(w.fear>=1){flee(g,w,'它受惊跑远了。蹲下，隔几步观察它。'); continue;}
    if(d<8.5&&!near&&w.fear<.2){
      w.state='watch';w.speed=0;w.yaw=yawTo(w,h);continue;
    }
    w.state='roam';
    const home=habitats.find(l=>l.id===w.id);
    const angle=w.phase*.24;
    const dest={x:home.x+6*sin(angle),z:home.z+4*cos(angle*1.43)};
    walkTo(w,dest,kind.pace,dt,g.s.built.bridge,.75);
  }
}
const {sin,cos}=Math;
