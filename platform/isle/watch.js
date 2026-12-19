// The same companion that travelled here must actually reach its post.
// A night is a saveable, pausable part of an outing, not a menu roll.
import { arms, camp, items, levelOf, distance, yawTo, clamp } from './catalog.js';
import { earn } from './company.js';
import { walkTo } from './travel.js';
import { atDawn, lampLife, nearPlace } from './port/town.js';
import { towerStats,towerRange,sideName } from './port/book.js';
import { entry, lanes, forecast, strength, towerTarget, stoneCast, woundLamp, landStones } from './port/waves.js';
import { huntReward } from './port/wilds.js';

export function startWatch(g,automatic=false) {
  const s=g.s;
  if(g.tempting)return g.say('先结束和野兽的互动，再来守灯。');
  if(s.night)return false;
  const beacon=s.port&&(automatic||nearPlace(g,'pilot'));
  if(!beacon&&(!g.atCamp||!g.bag.count('wick')))return g.say(s.port?'请到信号灯旁找阿汐。':'把长明灯芯带到营地才能点灯。');
  const n=s.nights+1, cap=lampLife(s), lane=n%2?'west':'east',alt=lane==='west'?'east':'west';
  const lineup=[lane,lane,alt,alt,lane,alt,lane,lane,alt,alt,lane];
  const schedule=s.port?forecast(n).schedule.slice():lineup.map((side,k)=>({side,t:2.4+k*1.72+Math.floor(k/4)*3.1,big:k===10||n>=2&&k===5}));
  s.night={n,t:0,schedule,foes:[], hp:cap,max:cap,timers:{west:0,east:0},score:{west:0,east:0},leaks:{west:0,east:0},heroHits:0,total:schedule.length,petHits:{},first:null};
  if(s.port){
    Object.assign(s.night,{wave:1,towerHits:{west:0,east:0},rocks:[],stones:0});
    s.port.remaining=0;g.focus=null;
    g.fx('alarm',camp,'');
  }
  for(const p of s.pets)p.hits=0;
  g.hero.crouch=false;g.destination=null;g.pin=null;
  if(g.hero.slots.weapon!=='blade')g.wear('blade');
  g.say('雾灯已燃 · 第一拨从'+arms[lane].name+'来。靠近后按住攻击。');
  return true;
}
function hurt(g,f,damage,attacker){
  if(f.hp<=0)return;
  const night=g.s.night;
  f.hp=Math.max(0,f.hp-damage);f.flash=.18;
  const isPlayer=attacker===g.hero;
  g.fx('hit',f,'−'+damage);
  if(isPlayer&&night)night.heroHits++;
  else if(attacker.id){
    attacker.hits++;
    if(night)night.petHits[attacker.id]=(night.petHits[attacker.id]||0)+1;
    if(attacker.hits%4===0||!f.hp)earn(g,attacker,1);
  }
  if(!night)f.alert=true;
  if(f.hp===0){
    if(night)night.score[f.side]++;else huntReward(g,f);
    f.fade=.36;g.fx('burst',f,'');
  }
}
export function attack(g) {
  const h=g.hero;
  if(h.busy>0||h.roll>0||h.cooldown>0||h.stun>0||h.stamina<4)return false;
  const stats=g.stats;
  h.stamina-=4;h.cooldown=.44;h.pose='swing';h.busy=.26;
  const targets=g.foes.filter(a=>a.hp>0&&distance(a,h)<3.7).sort((a,b)=>distance(a,h)-distance(b,h));
  if(targets.length)h.yaw=yawTo(h,targets[0]);
  g.fx('swing',h,'');
  for(const f of targets)if(Math.cos(h.yaw-yawTo(h,f))>-.25)hurt(g,f,stats.attack,h);
  return true;
}
function target(foes,at,reach) {
  let best=null;
  for(const f of foes){
    const d=distance(f,at);
    if(f.hp>0&&d<reach){best=f;reach=d;}
  }
  return best;
}
export function guard(g,p,goal,dt) {
  if(p.order==='home'||p.order==='courier')return false;
  const stats=levelOf(p),roam=p.order==='follow'?9:6;
  if(distance(p,goal)>roam+3)return false;
  const foe=g.s.night?target(g.foes,goal,roam+stats.range*.55):
    target(g.foes.filter(f=>f.alert),g.hero,7);
  if(!foe)return false;
  p.yaw=yawTo(p,foe);
  if(distance(p,foe)>stats.range)walkTo(p,foe,stats.speed,dt,g.s.built.bridge,stats.range-.14);
  else {
    p.speed=0;
    if(!p.cooldown){
      p.cooldown=stats.interval;
      if(stats.range>3)g.fx('bolt',p,'',foe);
      hurt(g,foe,stats.damage,p);
    }
  }
  return true;
}
export function finishWatch(g,held) {
  const s=g.s,w=s.night;
  if(!w)return;
  s.last={held,n:w.n,secs:Math.ceil(w.t),health:w.hp,max:w.max,scores:w.score,leaks:w.leaks,first:w.first,hits:w.heroHits,pets:w.petHits,
    posts:s.pets.map(p=>({id:p.id,order:p.order,level:levelOf(p).level}))};
  if(s.port)Object.assign(s.last,{towerHits:w.towerHits,stones:w.stones});
  s.night=null;g.hero.stun=0;g.hero.stamina=g.stats.max;
  const line=held?'雾灯守住了':'雾灯熄灭了';
  if(held){
    s.nights++;
    if(!g.owns('medal')&&!g.bag.give('medal')){
      const cargo=s.bag.findLast(r=>items.get(r.item).kind==='material')||s.bag.findLast(r=>items.get(r.item).hp);
      if(cargo){
        g.stow(cargo.item,cargo.n);
        g.bag.give('medal');
        s.last.stored=items.get(cargo.item).name;
        s.log.unshift('腾出一格放徽章，'+s.last.stored+'已送回营地储物箱');
      }
    }
    for(const p of s.pets)if(p.hits)earn(g,p,3);
    g.fx('level',camp,'');
    if(!s.port)g.record('第 '+w.n+' 夜 · '+line+'，剩 '+w.hp+' 点灯火');
  } else {
    g.hero.hp=Math.max(50,g.hero.hp);
    if(!s.port)g.record('第 '+w.n+' 夜 · '+line+'，灯芯还在');
  }
  if(s.port)atDawn(g);
  g.open('end',s.port?'harbor':'watch');
}
export function watchStep(g,dt) {
  const s=g.s,w=s.night,h=g.hero;
  if(!w)return;
  w.t+=dt;
  while(w.schedule[0]?.t<=w.t) {
    const {side,big,siege,wave}=w.schedule.shift();
    if(s.port&&w.wave!==wave){
      w.wave=wave;g.say('第 '+wave+' 波 · '+sideName[side]+'路来敌');
    }
    const max=s.port?strength(w.n,big,siege):(big?78:31)+Math.min(30,w.n-1)*5;
    const f={...entry(side),id:'foe'+w.schedule.length,hp:max,max,yaw:Math.PI,side,big,cooldown:.5,flash:0,speed:0,passing:false};
    if(s.port){
      Object.assign(f,{siege,inPort:s.port.supply});
      if(siege)g.say(sideName[side]+'路投石兽！'+(s.bolts[side]?'弩台会瞄准它，拦住冲向灯座的夜兽。':'点路口标志去拦截。'));
    }
    w.foes.push(f);g.fx('spawn',f,'');
  }
  for(const [key,a] of Object.entries(arms)){
    if(!s.bolts[key])continue;
    w.timers[key]=Math.max(0,w.timers[key]-dt);
    const foe=s.port?towerTarget(w.foes,key,towerRange):target(w.foes,a,10);
    if(foe&&!w.timers[key]){
      const stats=s.port?towerStats[s.bolts[key]]:{damage:8,delay:1.2};
      if(s.port)w.towerHits[key]++;
      g.fx('bolt',a,'',foe);hurt(g,foe,stats.damage,a);w.timers[key]=stats.delay;
    }
  }
  if(s.port)landStones(g,dt);
  for(const f of w.foes){
    if(f.hp<=0){f.fade-=dt;continue;}
    f.flash=Math.max(0,f.flash-dt); f.cooldown=Math.max(0,f.cooldown-dt);
    const fork=s.port?lanes[f.side]:arms[f.side];
    if(distance(f,fork)<(s.port?1.36:1.9))f.passing=true;
    if(s.port&&stoneCast(g,f,dt))continue;
    const who=[h,...s.pets].filter(a=>a.hp>0&&!a.stun&&!a.down&&distance(a,f)<2.25).sort((a,b)=>distance(a,f)-distance(b,f))[0];
    const here=distance(f,camp)<2.35;
    if((who||here)&&!f.cooldown&&!f.windup)f.windup=.56;
    if(f.windup>0) {
      f.speed=0;f.windup=Math.max(0,f.windup-dt);
      if(!f.windup) {
        f.cooldown=1.22;g.fx('slam',f,'');
        if(who&&who===h){
          if(h.roll>0)continue;
          const n=Math.max(2,(f.big?26:15)-g.stats.armor);
          h.hp=Math.max(0,h.hp-n);h.flash=.28;g.fx('hurt',h,'−'+n);
          if(!h.hp){h.stun=3;g.say('被击倒了，3 秒后在信号灯旁站起。');}
        }else if(who) {
          const n=f.big?19:9;
          who.hp=Math.max(0,who.hp-n);who.flash=.27;
          if(!who.hp){who.down=12;g.fx('warn',who,'休养中');}
        }else if(here){
          const n=f.big?22:10;
          woundLamp(g,f,n);
        }
      }
    }else if(!here&&!who) {
      const slow=s.port?.fences[f.side]&&distance(f,arms[f.side])<5?.53:1;
      const speed=((f.big?2.55:3.55)+clamp(w.n-1,0,6)*.1)*slow;
      walkTo(f,f.passing?camp:fork,speed,dt,s.built.bridge,1.2);
    }else {f.yaw=yawTo(f,who||camp);f.speed=0;}
  }
  w.foes=w.foes.filter(f=>f.hp>0||f.fade>0);
  if(w.hp<=0)finishWatch(g,false);
  else if(!w.schedule.length&&!w.foes.length&&!w.rocks?.length)finishWatch(g,true);
}
