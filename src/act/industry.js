import {activeActor} from './react.js';
import {edgeDistance} from './place.js';

// The camp has no second purse, storage or building registry. Validate a whole
// batch before trading with the bag. Shifts are earned in play, never by idling.
export function checkCamp(line,items) {
  const p=line.camp;
  if(!p)return [];
  const bad=[], ids=new Set((line.builds || []).map(b=>b.id)), known=new Set(items.map(d=>d.id));
  const positive=n=>Number.isSafeInteger(n)&&n>0;
  const goods=a=>Array.isArray(a) && a.every(row=>Array.isArray(row) && known.has(row[0]) && positive(row[1])) &&
    new Set(a.map(row=>row[0])).size===a.length;
  // A camp may be only the ground its walls stand on: no benches, then no shifts and no orders either.
  const bare=!p.shifts && !p.builds?.length && !p.market?.length;
  if(!bare&&!positive(p.shifts)||!positive(p.radius)||!line.free)bad.push('营建需要工班、范围和自由摆放');
  if(!bare && (!Array.isArray(p.builds) || !p.builds.length))return [...bad,'没有工场图纸'];
  const ratio=n=>n>0 && n<=1 && Number.isFinite(n);
  if(p.cell!=null && !(p.cell>=2 && p.cell<=6 && (p.frame==null || positive(p.frame))))bad.push('营地格子要 2 到 6 米');
  if(p.repair && (!known.has(p.repair.item)||!ratio(p.repair.fraction)||
    (p.repair.cooldown!=null && !positive(p.repair.cooldown))))bad.push('抢修需要材料、修复比例和有效间隔');
  if(p.mend && !['hero','war','pet'].every(k=>ratio(p.mend[k])))bad.push('动手修要写平时、战时和伙伴每秒修多少');
  if(p.mend && !(p.mend.reach>0))bad.push('动手修要写够得着多远');
  if(bare)return bad;
  for(const b of p.builds){
    const r=b.support;
    if(r && (!['hero','ally','fort','shot'].includes(r.to) || !positive(r.radius) ||
      !Array.isArray(r.items) || !r.items.length || r.items.some(id=>!known.has(id)) ||
      (r.to==='hero' && r.items.some(id=>!items.some(d=>d.id===id && d.kind==='consumable' && d.use?.some(e=>e.heal>0)))) ||
      (r.to!=='shot' && (!ratio(r.threshold) || (r.to!=='hero' && !ratio(r.fraction))))))bad.push(b.name+' 的支援对象、用料或范围有误');
    if(ids.has(b.id))bad.push('重名的工场 '+b.id);
    ids.add(b.id);
    const g=b.grows;
    if(g && (!known.has(g.item) || !positive(g.every) || !positive(g.cap)))bad.push(b.name+' 的出产要写物品、间隔和存量');
    if(!Array.isArray(b.recipes) || (!b.recipes.length && !g && !b.beds) || b.recipes.some(r=>!goods(r?.need)||!goods([r.make])||
      !Number.isSafeInteger(r.fee)||r.fee<0))bad.push(b.name+' 的原料、产品或费用有误');
  }
  if(!Array.isArray(p.market)||!p.market.length || p.market.some(day=>!Array.isArray(day)||!day.length||
    day.some(o=>!o?.name||!goods(o.need)||!o.need.length||!positive(o.gold))))
    bad.push('商队订单要写物品、数量和报酬');
  return bad;
}

export function createIndustry({plan,world,placed,resting,cleared,canBuild,buildable,locate,upgrade,now=()=>0,worker=()=>null}) {
  const {bag,state}=world, day=state.stats.calendar ?? state.stats.cycle ?? 0;
  const kept=world.kept(), old=kept.industry;
  const ledger=old && typeof old==='object' && !Array.isArray(old) ? old : (kept.industry={});
  if(!Number.isSafeInteger(ledger.traded)||ledger.traded<0)ledger.traded=0;
  if(ledger.day!==day || !Array.isArray(ledger.done) || !Number.isSafeInteger(ledger.used) || ledger.used<0)
    Object.assign(ledger,{day,used:0,done:[]});
  // What the camp grows by itself: little, slowly, and no more than it holds.
  if(!ledger.stores || typeof ledger.stores!=='object' || Array.isArray(ledger.stores))ledger.stores={};
  const store=id=>{
    const s=ledger.stores[id];
    return Number.isSafeInteger(s?.n) && s.n>=0 && s.t>=0 && s.t<1 ? s : (ledger.stores[id]={n:0,t:0});
  };
  // A pair of paws helps, the right element more.
  const pace=(hand,g)=>hand ? 1+.4*hand.pace*(g.element && hand.element===g.element ? 2 : 1) : 1;
  const reach=(p,t)=>t.def?.span ? edgeDistance(p,t.at,t.def.span,t.yaw) : Math.hypot(p[0]-t.at[0],p[2]-t.at[2]);
  function grow(dt,hero,events){
    for(const t of placed()){
      const g=t.def?.grows;
      if(!g)continue;
      const s=store(t.base.id), hand=worker(t.base.id);
      if(s.n<g.cap){
        s.t+=dt*pace(hand,g)/g.every;
        while(s.t>=1 && s.n<g.cap){s.t-=1;s.n++;}
        if(s.n>=g.cap)s.t=0;
      }
      if(!s.n || !activeActor(hero) || reach(hero.ch.feet,t)>1.4 || !bag.give(g.item,s.n,{by:t.base.id}))continue;
      events.push({type:'harvest',id:t.id,item:g.item,n:s.n,at:[...t.at],text:t.def.name+'　'+bag.def(g.item).name+' +'+s.n});
      s.n=0;
    }
  }
  const orders=plan.market[day%plan.market.length] || [];
  const site=id=>placed().find(t=>t.base.id===id);
  const def=id=>plan.builds.find(d=>d.id===id);
  const limit=()=>plan.shifts+cleared()+(ledger.traded>=2?1:0);
  const shortage=need=>need.find(([id,n])=>bag.count(id)<n);
  // A mandate belongs to this physical workshop, for this watch. Selling
  // stock or spending it by hand takes priority. Rearming cannot reset a use.
  const assigned=new Map(), spent=new Set(), deliveries=new Map();
  // A manual patch and a standing order cannot both bill for the same
  // emergency. The cooldown stays with the building, even when it moves.
  const patched=new WeakMap();
  const ready=t=>!(patched.get(t)>now());
  const used=new Map(), losses=new Map();
  const add=(table,id)=>table.set(id,(table.get(id)||0)+1);
  function summary(){
    const list=items=>Array.from(items,([name,n])=>name+(n>1?' ×'+n:'')).join('、');
    return [
      ...(used.size?['支援耗材　'+list(used)]:[]),
      ...(losses.size?['战损　'+list(losses)]:[]),
    ];
  }
  let wave=0;
  function assign(id,item){
    const t=site(id);
    if(!canBuild() || !t)return '请在战前或波间安排';
    if(item==null){assigned.delete(id);return;}
    if(!t.base.support?.items.includes(item) || !bag.count(item))return '背包缺货';
    assigned.set(id,{t,item});
  }
  function restore(from,target,item,fraction,kind,events){
    const before=target.hp;
    if(!activeActor(target) || before>=target.hpMax)return false;
    if(kind==='hero'){
      if(!bag.use(item))return false;
    }else{
      if(!bag.take(item))return false;
      target.hp=Math.min(target.hpMax,before+Math.ceil(target.hpMax*fraction));
      world.emit('used',{item});
    }
    if(kind==='fort' && plan.repair?.cooldown)patched.set(target,now()+plan.repair.cooldown);
    add(used,bag.def(item).name);
    events.push({type:'supply',kind,by:from.id,to:target.id,item,amount:target.hp-before,
      from:[...(from.ch?.feet || from.at)],at:[...(target.ch?.feet || target.at)]});
    return true;
  }
  function support(round,combat,forts,events,field){
    if(!assigned.size || resting() || !round)return;
    if(round!==wave){spent.clear();wave=round;}
    for(const [id,{t,item}] of assigned){
      if(spent.has(id) || !bag.count(item) || t.hp<=0 || !forts.includes(t))continue;
      const r=t.base.support;
      const near=at=>Math.hypot(at[0]-t.at[0],at[2]-t.at[2])<=r.radius;
      if(r.to==='shot'){
        for(const e of events){
          if(e.type!=='shot' || (e.res!=='hit' && e.res!=='down') ||
            !forts.some(b=>b.id===e.by && b.def.shoots && b.hp>0 && near(b.at)))continue;
          if(!field?.deliverScroll(item,e.at))continue;
          add(used,bag.def(item).name);
          events.push({type:'supply',kind:r.to,by:t.id,to:e.to,item,from:[...t.at],at:[...e.at]});
          spent.add(id);break;
        }
      }else{
        const group=r.to==='hero'?[combat.hero]:r.to==='ally'?combat.allies:forts;
        let target=null;
        for(const b of group){
          if(t===b || !activeActor(b) || !near(b.ch?.feet || b.at) || b.hp>r.threshold*b.hpMax ||
             (r.to==='fort' && !ready(b)))continue;
          if(!target || b.hp/b.hpMax<target.hp/target.hpMax)target=b;
        }
        if(target && restore(t,target,item,r.fraction,r.to,events))spent.add(id);
      }
      if(spent.has(id)){
        const e=events.at(-1);
        deliveries.set(id,{item,round,amount:e.amount,count:(deliveries.get(id)?.count || 0)+1});
      }
    }
  }
  function quote(id,index){
    const b=site(id), recipe=def(id)?.recipes[index];
    if(!recipe || !b)return {why:'请先建造'};
    const {need,fee,make}=recipe;
    const out=[make[0],make[1]+b.lv];
    const changes=need.map(([item,n])=>[item,-n]);
    const why=!resting()?'战斗中':ledger.used>=limit()?'工班用完':fee>state.wallet.gold?'金币不足':
      shortage(need)?'缺原料':!bag.fits([...changes,out])?'背包已满':null;
    return {why,need,fee,out};
  }
  function order(index) {
    const o=orders[index];
    if(!o)return {why:'没有订单'};
    return {...o,why:ledger.done.includes(index)?'已交货':!resting()?'战斗中':shortage(o.need)?'缺货':null};
  }
  return {
    get open(){return resting();},
    radius:plan.radius,
    get canBuild(){return canBuild();},
    assign,support,summary,grow,
    /** Benches a companion can be put to work at (mods/pets.js). */
    jobs:()=>placed().filter(t=>t.def?.grows).map(t=>({id:t.base.id,name:t.base.name,at:t.at,element:t.def.grows.element || null})),
    /** What a bench holds, and who tends it. */
    held(id){
      const t=site(id),g=t?.def.grows;
      const hand=worker(id);
      return g ? {...g,...store(id),hand,pace:pace(hand,g)} : null;
    },
    broken(t){
      add(losses,t.def.name);
      if(t.base?.recipes)assigned.delete(t.base.id);
    },
    get maintenance(){return plan.repair;},
    get hasOrders(){return assigned.size>0;},
    canRepair(t){
      return !!plan.repair && !!t.base && t.hp>0 && t.hp<t.hpMax && ready(t) && bag.count(plan.repair.item)>0;
    },
    repair(hero,t,events){
      const r=plan.repair;
      return activeActor(hero) && !resting() && this.canRepair(t) && placed().includes(t) &&
        restore(hero,t,r.item,r.fraction,'fort',events);
    },
    get sites(){return plan.builds.map(b=>{
      const t=site(b.id),order=assigned.get(b.id);
      return {b,t,why:buildable(b),last:deliveries.get(b.id),armed:t && t===order?.t ? order.item : null};
    });},
    get stock(){return {day:day+1,traded:ledger.traded,shifts:limit()-ledger.used,gold:state.wallet.gold};},
    get orders(){return orders.map((_,i)=>order(i));},
    bag,quote,locate,upgrade,
    /** One batch. fine: a good blow of the hammer over it, one more of what it makes (estate.js). */
    work(id,index,fine=false){
      const {why,need,fee,out}=quote(id,index);
      if(why)return why;
      for(const row of need)bag.take(...row);
      state.wallet.gold-=fee;
      ledger.used++;
      bag.give(...out,{by:id});
      if(fine && !bag.def(out[0]).slot)bag.give(out[0],1,{by:id}); // a second coat is no reward
      if(fee)world.emit('spent',{gold:fee,on:id,use:'work'});
    },
    ship(index){
      const {why,need,gold}=order(index);
      if(why)return why;
      for(const row of need)bag.take(...row);
      ledger.done.push(index);ledger.traded++;
      state.wallet.gold+=gold;
      world.emit('earned',{gold,by:'market'});
    },
  };
}
