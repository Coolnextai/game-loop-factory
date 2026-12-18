// The same companion that travelled here must actually reach its post.
// A night is a saveable, pausable part of an outing, not a menu roll.
import { arms, camp, items, levelOf, distance, yawTo, clamp } from './catalog.js';
import { earn } from './company.js';
import { walkTo } from './travel.js';

export function startWatch(g) {
  const s=g.s;
  if(g.tempting)return g.say('先结束和野兽的互动，再来守灯。');
  if(s.night||!g.atCamp||!g.bag.count('wick'))return g.say('把长明灯芯带到营地才能点灯。');
  const n=s.nights+1, cap=110+(s.built.fort?50:0), lane=n%2?'west':'east',alt=lane==='west'?'east':'west';
  const lineup=[lane,lane,alt,alt,lane,alt,lane,lane,alt,alt,lane];
  const schedule=lineup.map((side,k)=>({side,t:2.4+k*1.72+Math.floor(k/4)*3.1,big:k===10||n>=2&&k===5}));
  s.night={n,t:0,schedule,foes:[], hp:cap,max:cap,timers:{west:0,east:0},score:{west:0,east:0},leaks:{west:0,east:0},heroHits:0,total:lineup.length,petHits:{},first:null};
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
  if(isPlayer)night.heroHits++;
  else if(attacker.id){
    attacker.hits++;
    night.petHits[attacker.id]=(night.petHits[attacker.id]||0)+1;
    if(attacker.hits%4===0||!f.hp)earn(g,attacker,1);
  }
  if(f.hp===0){night.score[f.side]++;f.fade=.36;g.fx('burst',f,'');}
}
export function attack(g) {
  const h=g.hero;
  if(h.busy>0||h.roll>0||h.cooldown>0||h.stun>0||h.stamina<4)return false;
  const stats=g.stats;
  h.stamina-=4;h.cooldown=.44;h.pose='swing';h.busy=.26;
  const targets=(g.s.night?.foes||[]).filter(a=>a.hp>0&&distance(a,h)<3.7).sort((a,b)=>distance(a,h)-distance(b,h));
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
  const foe=target(g.s.night.foes,goal,roam+stats.range*.55);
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
    g.record('第 '+w.n+' 夜 · '+line+'，剩 '+w.hp+' 点灯火');
  } else {
    g.hero.hp=Math.max(50,g.hero.hp);
    g.record('第 '+w.n+' 夜 · '+line+'，灯芯还在');
  }
  g.open('end','watch');
}
export function watchStep(g,dt) {
  const s=g.s,w=s.night,h=g.hero;
  if(!w)return;
  w.t+=dt;
  while(w.schedule[0]?.t<=w.t) {
    const {side,big}=w.schedule.shift();
    const max=(big?78:31)+Math.min(30,w.n-1)*5;
    const f={x:side==='west'?-16:16,z:3,id:'foe'+w.schedule.length,hp:max,max,yaw:Math.PI,side,big,cooldown:.5,flash:0,speed:0,passing:false};
    w.foes.push(f);g.fx('spawn',f,'');
  }
  for(const [key,a] of Object.entries(arms)){
    if(!s.bolts[key])continue;
    w.timers[key]=Math.max(0,w.timers[key]-dt);
    const foe=target(w.foes,a,10);
    if(foe&&!w.timers[key]){
      g.fx('bolt',a,'',foe);hurt(g,foe,8,a);w.timers[key]=1.2;
    }
  }
  for(const f of w.foes){
    if(f.hp<=0){f.fade-=dt;continue;}
    f.flash=Math.max(0,f.flash-dt); f.cooldown=Math.max(0,f.cooldown-dt);
    if(distance(f,arms[f.side])<1.9)f.passing=true;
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
          w.leaks[f.side]+=Math.min(w.hp,n);w.hp=Math.max(0,w.hp-n);
          w.first??={at:Math.ceil(w.t),side:f.side};g.fx('hurt',camp,'−'+n);
        }
      }
    }else if(!here&&!who) {
      walkTo(f,f.passing?camp:arms[f.side],(f.big?2.55:3.55)+clamp(w.n-1,0,6)*.1,dt,s.built.bridge,1.2);
    }else {f.yaw=yawTo(f,who||camp);f.speed=0;}
  }
  w.foes=w.foes.filter(f=>f.hp>0||f.fade>0);
  if(w.hp<=0)finishWatch(g,false);
  else if(!w.schedule.length&&!w.foes.length)finishWatch(g,true);
}
