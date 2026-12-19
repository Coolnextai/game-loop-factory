import { distance,items,camp,labelCost } from '../catalog.js';
import { findPlace,objects } from '../island.js';
import { station,daylight,sideName,equipment,towerCost,offered } from './book.js';
import { forecast } from './waves.js';

const updates={
  camp:{name:'港口信号灯',text:'守住雾灯才能接船。白天查看波次和驻守，准备好可提前入夜。'},
  west:{text:'夜兽从西北方经过。可装弩机、架木障，也可以派伙伴来守。'},
  east:{text:'夜兽从东北方经过。可装弩机、架木障，也可以派伙伴来守。'},
  wreck:{text:'沉船旁有银鳞鱼、星砂和灯尾狐的足迹，小心沿岸雾狼。'},
};
export const portMap=objects.map(o=>updates[o.id]?{...o,...updates[o.id]}:o);
export const place=id=>portMap.find(o=>o.id===id)||station(id);
export const portLight=s=>s.night?'night':s.port.remaining<=60?'watch':s.port.remaining<=daylight(s.days)*.52?'trail':'mill';
export function goalFor(g,k){
  return g.s.port.people.some(o=>o.id===k)?g.world.find(o=>o.id===k):place(k);
}
function danger(g,goal){
  const {night:w,bolts}=g.s;
  const foes=w.foes.filter(f=>f.hp>0);
  if(foes.some(f=>!f.siege&&distance(f,camp)<7))return goal('夜兽逼近信号灯','守住灯座 · 靠近后按住攻击','camp');
  const siege=foes.find(f=>f.siege&&!bolts[f.side]);
  if(siege)return goal('拦住'+sideName[siege.side]+'路投石兽','点路口标志迎击 · 它会隔空砸灯',siege.side);
  const ranged=foes.find(f=>f.siege);
  if(ranged)return goal(sideName[ranged.side]+'口弩台正拦截投石兽','留意冲过弩台的夜兽 · 守住灯座','camp');
  const first=w.schedule[0];
  return goal('第 '+w.wave+' / 3 波 · 守住信号灯',first?sideName[first.side]+'路 · '+Math.ceil(first.t-w.t)+' 秒后来敌':'击退最后的夜兽','camp');
}
// The approach to either guard post is still part of town. Warnings
// should keep a local build possible without sending anyone out to mine.
export const outsideTown=point=>distance(point,camp)>20;
export function portTask(g){
  const {port:p,night:w,bolts,nights}=g.s;
  const {lead,other,ship}=forecast(nights+1);
  const urgent=!w&&p.remaining<=60;
  const recall=()=>({
    title:outsideTown(g.hero)?'鸣钟了 · 回港迎敌':'鸣钟了 · 到灯下迎敌',
    hint:outsideTown(g.hero)?'天黑自动开战，别留在野外':'来不及远行，看看两路驻守',
    target:place('camp'),
  });
  if(urgent&&(p.remaining<=10||outsideTown(g.hero)))return recall();
  const goal=(title,hint,key)=>{
    const target=typeof key==='string'?goalFor(g,key):key;
    return urgent&&outsideTown(target)?recall():{title,hint,target};
  };
  if(w)return danger(g,goal);
  const lane=!bolts[lead]?lead:!bolts[other]&&nights>0?other:null;
  if(lane){
    const where=sideName[lane]+'口';
    if(g.bag.count('kit'))return goal('去'+where+'安装弩台','带弩机到岔口 · 优先拦投石兽',lane);
    if(g.quantity('kit'))return goal('去仓箱取出弩机','带在身上才能装到'+where,'locker');
    if(!nights&&p.supply==='late'&&bolts[other]===1)
      return goal('取回'+sideName[other]+'口弩机','移到'+where+'拦投石兽 · 不用重造',other);
    const cost=equipment.kit.need;
    const need=Object.keys(cost).find(id=>g.quantity(id)<cost[id]);
    if(!need)return goal('到铁匠铺打造弩机',labelCost(cost)+' · 备战'+where,'bench');
    const courier=g.s.pets.find(a=>a.order==='courier');
    if(g.quantity(need)+(courier?.carried[need]||0)>=cost[need])
      return goal('去铁匠铺等小岚','材料正送往仓箱 · 送达后可以直接打造','bench');
    const qty=g.quantity(need),item=items.get(need).name;
    const field=g.nearest(need,need==='ore'?findPlace('cape'):g.hero);
    const shop=offered(g.s,need)&&(urgent||!field||need!=='ore'||p.plan!=='mine');
    const hint=where+'缺弩台 · '+item+' '+qty+'/'+cost[need]+(shop?' · 也能采集':need==='ore'?' · 小心雾狼':'');
    if(!shop&&!field)return goal('暂时缺少'+item,'资源稍后恢复 · 也可以派伙伴守岗','camp');
    return goal(shop?'找麦叔买'+item:'收集'+item+'造弩',hint,shop?'vendor':field);
  }
  const level=Math.min(3,Math.floor(nights/2)+1);
  const upgrade=[lead,other].find(id=>bolts[id]<level);
  if(upgrade){
    const next=bolts[upgrade]+1,cost=towerCost[next];
    const missing=Object.keys(cost).find(k=>g.quantity(k)<cost[k]);
    const hint=sideName[upgrade]+'口升 '+next+' 级 · '+labelCost(cost);
    if(missing){
      const shop=offered(g.s,missing),item=items.get(missing).name;
      const field=g.nearest(missing,missing==='ore'?findPlace('cape'):g.hero);
      if(shop||field)return goal(shop?'找麦叔买'+item:'采集'+item+'备战',hint,shop?'vendor':field);
    }else{
      const inStore=Object.keys(cost).some(key=>g.bag.count(key)<cost[key]);
      return goal((inStore?'去仓箱取料':'升级')+sideName[upgrade]+'口弩台',hint,inStore?'locker':upgrade);
    }
  }
  const hint=level===3?'可找禾婶备餐 · 灯下提前入夜':bolts[other]?'看布防或提前入夜':'可派小岚驻守'+sideName[lead]+'口，再点灯';
  return goal('回灯下迎接'+ship.name,hint,'camp');
}

export function advanceDay(g,dt){
  const p=g.s.port,prev=p.remaining;
  p.remaining=Math.max(0,p.remaining-dt);
  for(const t of [60,30,10])if(prev>t&&p.remaining<=t){
    g.fx('alarm',g.hero,'');
    const far=outsideTown(g.hero);
    if(t===30&&far&&!g.tempting&&!g.destination)g.stop();
    g.say('离夜袭还有 '+t+' 秒 · '+(far?'回港守灯，地图可引路':t>10?'还可在镇里布防，别走远':'两路即将来敌，准备迎战'));
  }
  if(!p.remaining){
    if(g.tempting)g.abandon();
    g.start(true);
  }
}
