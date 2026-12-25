// The defence owns the actual hearth and fort HP. A menu is only a quote.
// Rebuild that quote on action so a second input can't buy with stale stock.
export function createUpkeep({guard,world,put,free,level,ruins=null,restore=()=>'',rehearse=()=>false}) {
  const cfg=guard.upkeep;
  if(!cfg)return null;
  const {stats,wallet}=world.state,bag=world.bag,{item,tiers}=cfg;
  const crystal=bag.def(item)?.name;
  const count=x=>Number.isSafeInteger(x)&&x>0;
  if(!crystal || !Array.isArray(tiers) || !tiers.length ||
    tiers.some(t=>!t?.name || ![t.n,t.hp,t.gold,t.repair].every(count) || t.fort!=null&&!count(t.fort)))
    throw new Error('守点加固需要材料、等级、费用、耐久与修复量');
  let tier=Math.min(tiers.length,Math.max(0,Math.floor(stats.campTier || 0)));
  for(const t of tiers.slice(0,tier))guard.hp=guard.hpMax+=t.hp;
  const drills=level.harder?.drills?.filter(t=>t.name && level.cycle>=t.at);
  const intel=drills?.at(-1);
  const report=intel ? intel.name+' · '+intel.hint : level.waves?.watch?.chapters?.[level.cycle]?.brief;
  const broken=()=>!!cfg.rebuild && !!stats.ruined;
  if(broken())guard.hp=0;
  let feedback='';
  // All that fell put up again, and all that is hurt made good, in one go: a night's damage must not take a day of errands.
  function again(){
    const q=ruins?.quote();
    if(!q || !q.all && !q.hurt)return [];
    return [{id:'restore',symbol:'repair',name:'一键复原',n:0,cost:0,price:q.cost?q.cost+' 金':'不花钱',
      text:(q.all?(q.n<q.all?'钱够重建 '+q.n+'/'+q.all+' 处（全部要 '+q.total+' 金），先立弩塔':'重建 '+q.all+' 处废墟，等级都还在'):'')+(q.hurt?(q.all?'；':'')+'修好 '+q.hurt+' 处损伤':''),
      blocked:q.n || q.hurt?null:'差 '+Math.max(1,Math.min(...q.rows.map(r=>ruins.cost(r)))-wallet.gold)+' 金',apply:restore}];
  }
  function actions(){
    const now=tiers[tier-1],next=tiers[tier],list=[];
    if(broken()){
      const n=cfg.rebuild.n;
      return [{id:'rebuild',symbol:'repair',name:'重建营火',text:'重燃营火，恢复原有等级',n,cost:0,
        price:crystal+' ×'+n,blocked:bag.count(item)<n?'还差 '+(n-bag.count(item))+' · 营地外围寻找矿脉':null,
        apply(){delete stats.ruined;guard.hp=guard.hpMax;return stats.truce?'营火已重建 · 今晚仍休战':'营火已重建';}},...again()];
    }
    list.push(...again());
    if(next)list.push({id:'upgrade',name:'加固为'+next.name,n:next.n,cost:next.gold,
      text:'耐久上限 '+guard.hpMax+' → '+(guard.hpMax+next.hp)+' · 每次修复 '+next.repair+
        (next.fort?'，同时修复附近工事':'，解锁波间修复'),
      apply(){
        guard.hp+=next.hp;guard.hpMax+=next.hp;
        stats.campTier=++tier;
        return next.name+' · 耐久上限 +'+next.hp;
      }});
    if(now){
      const forts=now.fort?put().filter(b=>b.hp<b.hpMax &&
        Math.hypot(guard.at[0]-b.at[0],guard.at[2]-b.at[2])<=(level.line.camp?.radius??guard.r??0)):[];
      const n=Math.min(now.repair,guard.hpMax-guard.hp);
      list.push({id:'repair',name:now.fort?'整修营地':'修复营火',n:1,cost:0,blocked:!n&&!forts.length?'完好':null,
        text:!n&&!forts.length?'受损时消耗 '+crystal+' 恢复耐久':
          [n?'营火 +'+Math.ceil(n):'',forts.length?forts.length+' 座工事各恢复至多 '+now.fort:''].filter(Boolean).join(' · '),
        apply(){
          guard.hp+=n;
          for(const b of forts)b.hp=Math.min(b.hpMax,b.hp+now.fort);
          return '已修复营火'+(forts.length?'与 '+forts.length+' 座工事':'');
        }});
    }
    const quoted=list.map(a=>({...a,price:a.price || [a.cost&&a.cost+' 金',crystal+' ×'+a.n].filter(Boolean).join(' · '),
      blocked:a.blocked || (wallet.gold<a.cost?'差 '+(a.cost-wallet.gold)+' 金':
        bag.count(item)<a.n?'差 '+(a.n-bag.count(item))+' '+crystal:null)}));
    // A rehearsal belongs to the camp, next to the fire. It is not a menu.
    if(rehearse())quoted.push({id:'drill',name:'沙盘演练',price:'不计胜负',
      text:'照着现在的布防推演一夜，可守可攻，不耗物资和时间'});
    return quoted;
  }
  return {
    available:free,get ruined(){return broken();},
    get tier(){return tier;},
    clear(){feedback='';},
    choice(){
      return {service:'camp',title:broken()?'熄灭的营火':tiers[tier-1]?.name || guard.name,kicker:'营火 · '+(tier+1)+' 级',
        balance:wallet.gold+' 金　'+crystal+' ×'+bag.count(item),
        meter:[Math.ceil(guard.hp),guard.hpMax],about:feedback || (stats.truce?'休战日 · 今夜不受袭':broken()?'矿脉在营地外围，采晶后回来重建':report),skip:'返回防线',
        options:actions().map(({apply,...o})=>o)};
    },
    choose(i){
      const a=actions()[i];
      if(a?.id==='drill')return {drill:true};
      if(!free() || !a || a.blocked || a.n && !bag.take(item,a.n))return;
      wallet.gold-=a.cost;
      feedback=a.apply();
      world.emit('spent',{gold:a.cost,on:a.id,use:'camp'});
    }
  };
}
