import { clamp,distance,yawTo } from '../catalog.js';
import { walkTo } from '../travel.js';
import { patrols } from './book.js';

export function newPatrols(n){
  const hp=62+Math.min(7,n-1)*6;
  return patrols.map((v,i)=>({...v,id:'wolf'+i,i,hp,max:hp,yaw:2.5,speed:0,cooldown:.45,flash:0,alert:false}));
}

export function huntReward(g,f){
  g.s.port.hunt++;
  g.s.wallet.gold+=3;
  const picked=g.bag.give('star',1);
  if(!picked)g.s.store.star=(g.s.store.star||0)+1;
  g.record('击退'+f.name+' · +3 金，星砂 +1'+(picked?'':' 已入库'));
}

// Wolves patrol a resource rather than spawning on the player's path.
// Stay low to take a detour, fight for a drop or outrun their short pursuit.
export function patrolStep(g,dt){
  const {port:p,time}=g.s,h=g.hero;
  for(const f of p.raiders){
    if(f.hp<=0){f.fade-=dt;continue;}
    const anchor=patrols[f.i];
    const sight=(h.crouch?4.1:h.running?10:8)*(1-g.stats.quiet);
    const d=distance(f,h);
    f.flash=Math.max(0,f.flash-dt);f.cooldown=Math.max(0,f.cooldown-dt);
    if(f.alert&&(d>14||distance(anchor,h)>15||h.stun))f.alert=false;
    if(!f.alert&&!h.stun&&d<sight&&distance(h,anchor)<14){
      f.alert=true;
      g.fx('warn',f,'！');
      g.say(f.name+'发现你了！攻击或翻滚躲开，也能跑出领地。');
    }
    const friend=g.companion;
    const target=friend&&distance(f,friend)<Math.min(d,2.05)?friend:h;
    if(f.windup>0){
      f.speed=0;f.windup=Math.max(0,f.windup-dt);
      if(!f.windup){
        f.cooldown=1.32;g.fx('slam',f,'');
        if(distance(f,target)>2.55||target.roll||target.stun||target.down)continue;
        const loss=target===h?Math.max(5,22-g.stats.armor):12;
        target.hp=Math.max(0,target.hp-loss);target.flash=.3;
        g.fx('hurt',target,'−'+loss);
        if(!target.hp&&target===h){
          g.stop();if(g.tempting)g.abandon();
          h.stun=2.4;h.crouch=false;
          p.remaining=Math.max(.01,p.remaining-18);
          g.record('巡守队送你回港 · 耽搁 18 秒，东西都还在');
        }else if(!target.hp)target.down=12;
      }
    }else if(f.alert){
      if(distance(target,f)<2.1){
        f.yaw=yawTo(f,target);f.speed=0;
        if(!f.cooldown)f.windup=.68;
      }else walkTo(f,h,4.25,dt,g.s.built.bridge,1.35);
    }else{
      const t=time*.27+f.i;
      const home={x:anchor.x+Math.sin(t)*2.65,z:anchor.z+Math.cos(t)*1.9};
      walkTo(f,home,clamp(distance(f,home),1.35,4.2),dt,g.s.built.bridge,.22);
    }
  }
  p.raiders=p.raiders.filter(f=>f.hp||f.fade>0);
}
