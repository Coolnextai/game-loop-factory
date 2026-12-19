// SU.32, design review for this trial. A check can require a real
// difference between two strategies. Do not infer the requirement from
// whichever options the tested game happens to expose.
import { isDeepStrictEqual as same } from 'node:util';

function duel(runs,tower,order='follow',move='lamp'){
  return runs.battles?.tests?.find(r=>r.tower===tower&&r.order===order&&r.move===move);
}

export const decisions={
  '出发前看见目标与两条路线':(_,views)=>['desktop','portrait','landscape','small'].every(id=>views[id]?.opening),
  '背包格子与信物能点到':(_,v)=>{
    const grids=['desktop','portrait','landscape','small'].map(k=>v[k]?.grid);
    return [...grids,v.small?.rotated].every(p=>p?.count===24&&p.wick&&p.min>=32&&
      p.max-p.min<=1&&p.square&&p.spill<=1&&p.seen>=2&&p.covered===0);
  },
  '买矿与冒险的代价':(r,v)=>{
    const [buy,mine,fight]=r.supply||[];
    if(!buy||!mine||!fight||!same(buy.start,mine.start)||!same(mine.start,fight.start))return false;
    const site=v.landscape?.wild;
    return site&&v.landscape.attacked&&(site.hero<100||site.pet<66||site.hunts>0)&&
      buy.back.ore>=2&&mine.back.ore>=2&&buy.back.hp>mine.back.hp&&buy.back.gold<mine.back.gold&&
      buy.back.seconds<mine.back.seconds&&fight.back.hunts>0&&fight.back.star>mine.back.star;
  },
  '买卖、入库与异地打造':(r,v)=>{
    const t=r.town;
    return v.portrait?.traded&&v.portrait.forgedFromStorage&&t?.sold?.left===0&&
      t.sold.gold>t.paid.gold&&t.stored.load<t.load&&t.stored.store.ore===2&&
      t.forged.store.ore===0&&t.forged.kits===1;
  },
  '委托改变守夜':(r,v)=>{
    const m=r.town?.meal,b=v.portrait?.first;
    return m&&m.after>m.before&&m.lamp===b?.max&&b.max>v.desktop?.first?.max&&b.won;
  },
  '同起点布防与亲自补位':r=>{
    const empty=duel(r,null),west=duel(r,'west'),east=duel(r,'east');
    const help=duel(r,'east','follow','west'),paired=duel(r,'west','west');
    if(!empty||![west,east,help,paired].every(d=>d&&same(d.start,empty.start)))return false;
    return !empty.win&&!east.win&&west.win&&west.turrets.west>0&&east.turrets.east>0&&
      east.stone>west.stone&&help.win&&help.hits>0&&paired.win&&paired.lamp>west.lamp;
  },
  '输赢改变次日与重试':(r,v)=>{
    const win=duel(r,'west')?.morning,loss=duel(r,'east')?.morning,retry=r.battles?.retry;
    return win&&loss&&win.ship!==loss.ship&&win.ore>loss.ore&&loss.ore===0&&
      loss.posts.east&&loss.next==='east'&&retry?.battle?.win&&retry.morning.ship===win.ship&&
      retry.morning.posts.west&&v.desktop?.dawnReloaded&&v.desktop?.second?.won&&
      v.small?.loss?.won===false&&v.small.shortage&&v.small.restarted&&v.portrait?.soup>0;
  },
  '三船归港与后续航次':(_,v)=>{
    const d=v.desktop;
    return d?.level===2&&d?.returned&&[d.first,d.second,d.third].every((r,i)=>
      r?.won&&r.day===i+1&&r.ship==='docked'&&r.earned>0)&&d.third.shots?.east>0&&d.third.shots?.west>0;
  },
  '镇内买卖与出门采集':r=>{
    const field=r.nights||[],town=r.shopping||[];
    const a=field.at(-1),b=town.at(-1);
    return field.length===10&&town.length===10&&same(field.slice(0,2),town.slice(0,2))&&
      town.every((row,i)=>row.win&&row.harvests===0&&row.goldLeft>=0&&row.day===i+1&&
        row.enemyHP===field[i].enemyHP&&same(row.posts,field[i].posts))&&
      a.harvests>0&&a.mill&&!b.mill&&a.goldLeft>b.goldLeft;
  },
  '连续十夜的投入与压力':r=>{
    const n=r.nights||[],end=n.at(-1);
    return n.length===10&&n.every((v,i)=>v.win&&v.day===i+1&&v.lamp>0)&&
      end.enemyHP>n[0].enemyHP&&end.petLevel>n[0].petLevel&&end.attack>n[0].attack&&
      end.armor>n[0].armor&&end.posts.every(x=>x===3)&&
      r.idle?.at(-1)?.win===false&&r.basic?.at(-1)?.win===false;
  },
};

export function gaps(runs,views,expected=Object.keys(decisions)){
  return expected.filter(id=>!decisions[id]?.(runs,views));
}
