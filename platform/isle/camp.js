import { icon } from './art.js';
import { arms, distance, items, species, levelOf, journeys } from './catalog.js';
import { btn, heading, line, titleTab, weight } from './widgets.js';
import { orders } from './company.js';
import { forecast } from './port/waves.js';
import { equipment } from './port/book.js';

function postInfo(g,id) {
  const p=g.s.pets.find(p=>p.order===id);
  return p?species[p.id].nick+(distance(p,arms[id])>2?' · 前往中':' · 就位'):g.s.bolts[id]?'蓝晶弩台':'无人值守';
}
function plan(g){
  const w=g.s.night;
  const ready=g.bag.count('wick')>0;
  const n=g.s.nights+1;
  return `<aside class="lighthouse slab">
    <div class="lantern">${icon('wick')}<div>第 ${n} 夜<h3>${w?'雾灯亮着':ready?'点亮雾灯':'寻找灯芯'}</h3></div></div>
    ${line('灯座生命',w?w.hp+' / '+w.max:g.s.built.fort?160:110)}
    ${Object.keys(arms).map(k=>btn('go:'+k,icon('post')+arms[k].name+'<b>'+postInfo(g,k)+'</b>'+icon('next'),'postLink')).join('')}
    <p>先守${n%2?'西':'东'}路。走到灯前拦住夜兽，按住攻击连续挥刀。路口可以让伙伴驻守，也能架弩。</p>
    <div class="actions">${w?btn('back','继续迎战','primary')+btn('quit','放弃本夜','secondary'):
      ready?btn('light',icon('wick')+'点灯迎战','primary'):btn('go:wreck',icon('walk')+'去沉船找灯芯','primary')}
      ${btn('panel:party',icon('party')+'安排伙伴','secondary')}</div>
    </aside>`;
}

export function campScreen(g,u){
  const s=g.s;
  if(s.night)return `<article class="panel sheet">${btn('back',icon('close'),'roundBtn close','返回')}${plan(g)}</article>`;
  const first=({mill:'mill',trail:'tree',watch:'fort'})[s.activeTrip];
  const blueprints=g.blueprints;
  const list=Object.keys(blueprints).sort((a,b)=>Number(b===first)-Number(a===first));
  const current=u.recipe||list.find(id=>!g.made(id))||'soup';
  const recipe=blueprints[current];
  const finished=!!s.port&&recipe.again&&g.bag.count(recipe.gift)>0;
  const canRepeat=Object.entries(recipe.need).every(([id,n])=>g.quantity(id)>=n);
  const deck=list.map(id=>{
    const r=blueprints[id], made=g.made(id),ready=Object.entries(r.need).every(([item,n])=>g.quantity(item)>=n);
    return btn('recipe:'+id,icon(id)+'<b>'+r.name+'</b><small class="'+(ready?'green':'')+'">'+
      (made?s.built[id]?'已完成':'已找到':ready?'可制作':'缺材料')+'</small>',id===current?'chosen':'');
  }).join('');
  const requirements=Object.entries(recipe.need).map(([id,n])=>{
    const total=g.quantity(id), lack=total<n;
    return `<div class="needs ${lack?'':'enough'}">${icon(id)}<div>${items.get(id).name}<small>随身 ${g.bag.count(id)} · 箱中 ${s.store[id]||0}</small></div>
      <b>${total} / ${n}</b>${lack?btn('find:'+id,'寻找','link'):icon('check')}</div>`;
  }).join('');
  const creation=`<section class="craft slab"><div class="subhead"><h3>${s.port?'阿砧的锻造台':'营火制作'}</h3><small>第 ${s.days} 天</small></div>
    <div class="book">${deck}</div><div class="campShort">
    ${s.port?btn('go:locker',icon('bag')+'走到仓箱','secondary'):
      btn('warehouse',icon('bag')+'储物箱','secondary')+btn('rest',icon('moon')+'休息到次日','secondary','全队恢复，矿石、树木和食物会重新出现')}</div></section>
    <section class="recipe slab">
      <div class="itemHead"><div class="itemBig">${icon(current)}</div><h3>${recipe.name}</h3></div>
      ${finished?forgeNext(g,current):''}
      ${s.port?'<p class="smithLine">'+icon('smith')+'<span><b>阿砧</b>　'+smithLine(g,current)+'</span></p>':''}<p>${recipe.info}</p>${g.made(current)?'<h4 class="green">'+(s.built[current]?'已完成':'已在岛上找到，无需再制作')+'</h4>':`<h4>材料 · 随身与储物箱共用</h4>${requirements}
      <div class="actions">${!finished||canRepeat?btn('make:'+current,icon('check')+(finished?'再做一件':recipe.name),finished?'secondary':'primary'):''}</div>`}
      ${s.port?(finished?'':forgeNext(g,current)):'<small>休息到次日会恢复全队，也会让野外资源再生。</small>'}</section>`;
  if(s.port)return `<article class="panel portBench">${titleTab(g,'hammer','铁匠铺')}<div class="campGrid">${creation}</div></article>`;
  return `<article class="panel camp">${titleTab(g,'camp','风车营地')}<div class="campGrid">${creation+plan(g)}</div></article>`;
}

function smithLine(g,id){
  const {nights,port,bolts}=g.s;
  if(id==='kit'&&g.bag.count('kit'))return '弩机装好了！去路口架起来，明天还能接着用。';
  if(id==='fence')return '竖在投石兽出没的路口。挡过一晚，明天就要换新的。';
  if(port.supply==='late')return '船没能进港，仓箱那点材料也能拿出来用。';
  if(!nights)return '第一座放西口。弩弦我来上，木头和蓝晶靠你了。';
  if(nights===1)return '铁船今晚到。先把两边守住，钢轮回来就能上三级。';
  if(bolts.east&&bolts.west)return '两边都有弩了，带材料到路口升级。木障也能给你争取时间。';
  return '钢轮到货了。用蓝晶和星砂就能把弩台升到三级。';
}
function forgeNext(g,id){
  const s=g.s,{lead,other}=forecast(s.nights+1);
  const slot=s.bolts[lead]&&!s.bolts[other]?other:lead;
  const has=g.bag.count('kit')||g.bag.count('fence');
  const target=has?slot:'vendor';
  const go=btn('go:'+target,icon('walk')+(has?'带去'+arms[target].name:'去麦叔的摊位'),has?'primary':'secondary');
  const grip='随身弩机 '+g.bag.count('kit')+' · 木障 '+g.bag.count('fence');
  return `<div class="forgeNext"><small>${grip}</small>
    ${go}${id==='kit'&&!has&&g.quantity('ore')<equipment.kit.need.ore?btn('mine',icon('pick')+'去西崖采矿','link'):''}</div>`;
}
export function storage(g){
  const rows=[...items.values()].filter(v=>v.kind!=='gear'&&v.kind!=='quest'&&(g.s.port||!['kit','fence'].includes(v.id)));
  const ok=g.canStore;
  const list=rows.map(({id,name})=>{
    const st=g.s.store[id]||0,bag=g.bag.count(id);
    return `<div class="stock">
      ${icon(id)}<b>${name}</b><div><small>随身</small>${bag}</div>
      <div><small>箱子</small>${st}</div>
      <div class="storeControls">${ok&&bag?btn('deposit:'+id,'存 1')+btn('store:'+id,'全存'):''}${ok&&st?btn('take:'+id,'取 1')+btn('withdraw:'+id,'全取'):''}</div>
    </div>`;
  }).join('');
  return `<article class="panel vault">${titleTab(g,'bag','营地储物箱')}
    <div class="storage slab"><div class="subhead">${weight(g)}${g.s.port?(ok?btn('depositAll','原料全存','link')+btn('go:bench','去打造'+icon('next'),'link'):btn('go:locker','前往仓箱'+icon('walk'),'link')):ok?btn('panel:camp','去制作'+icon('next'),'link'):btn('go:camp','回营地'+icon('walk'),'link')}</div>
    <p>${ok?'制作会先用随身材料，再用箱里存的。':g.s.port?'白天走到帐篷边的仓箱才能存取，在外面可以查看库存。':'靠近安静的营地才能存取物品。在外面可以查看库存。'}</p>${list}</div></article>`;
}
export function postScreen(g){
  const id=g.menu.id, p=g.s.pets.find(v=>v.order===id);
  const n=g.bag.count('ore'),name=arms[id].name;
  const available=g.s.pets.filter(a=>!a.down&&a.order!=='courier'&&a.order!==id);
  const commands=p?btn('order:'+p.id+':follow',icon(p.id)+'召回'+species[p.id].nick,'primary'):
    available.map(a=>btn('order:'+a.id+':'+id,icon(a.id)+'让'+species[a.id].nick+'留守','secondary')).join('');
  return `<article class="panel sheet"><section class="slab">
    ${btn('back',icon('close'),'roundBtn close','返回')}${heading(name,postInfo(g,id),'post')}
    <p>夜兽先经过岔口，再扑向信号灯。一个路口只能留下一位伙伴或一座弩台。</p>
    ${line('随身蓝晶',n+' 块')}<div class="actions">${g.s.bolts[id]?btn('back','知道了','primary'):
      commands+(p?'':btn(n>=2?'tower:'+id:'find:ore',icon('ore')+(n>=2?'架弩台 · 消耗 2 蓝晶':'去寻找蓝晶'),'primary'))}</div>
  </section></article>`;
}
export function endScreen(g){
  const id=g.menu.id,last=g.s.last,watch=id==='watch',wind=id==='mill';
  const won=!watch||last.held;
  const title=watch?(won?'雾灯守住了':'灯火熄灭了'):wind?'风车又转起来了':'风铃在营地响了';
  const sign=watch?'wick':wind?'mill':'seed';
  let content='';
  if(watch){
    const first=last.first;
    content=`<div class="profile">${line('坚持',last.secs+' 秒')}${line('剩余灯火',last.health+' / '+last.max)}
      ${line('西路击退',last.scores.west)}${line('东路击退',last.scores.east)}</div>
      ${line('灯火损失','西路 '+last.leaks.west+' · 东路 '+last.leaks.east)}
      ${line('旅人命中',last.hits+' 次')}
      ${last.posts.map(p=>line(species[p.id].nick+' · '+orders[p.order],(last.pets[p.id]||0)+' 次命中')).join('')}
      <p>${first?'第 '+first.at+' 秒，第一只漏过的是'+arms[first.side].name+'的夜兽。':'没有夜兽碰到灯。'}
      ${last.stored?last.stored+'已转存营地，腾出一格。':''}${won?(last.n===1?'拿到了守夜徽章。':'')+'下一拨从'+(last.n%2?'东':'西')+'边来，敌人会更耐打。':'灯芯还在。调整驻守或加固灯座，再站到灯前试一次。'}</p>`;
  }else{
    content=`<p>${wind?'风车给营地带来了风。用备用风帆做的新披肩已放进背包，换上它能跑得更远。':'星角鹿一路把种子带回家。以后照料过伙伴再回营休息，树下会有额外经验。'}</p>
      ${wind?line('这座岛上已采集',g.s.jobs+' 次')+line('小岚送货',g.s.pets[0].runs+' 趟'):
        line('追踪蹄印',g.s.tracks.length+' 处')+line('结伴同行','星角鹿 · 北峰石门')}
      ${g.s.pets.map(p=>line(species[p.id].nick,levelOf(p).level+' 级 · 累计经验 '+p.xp)).join('')}`;
  }
  const gift=watch?'medal':'sail';
  const next=watch?'watch':Object.keys(journeys).find(t=>!g.completed(t))||'watch';
  const go=watch?(won?'回营准备第 '+(last.n+1)+' 夜':'回营调整，再试一次'):'同岛继续 · '+journeys[next].name;
  return `<article class="panel outcome"><section class="slab">
    <div class="reward">${icon(sign)}</div>${heading(title,watch?'第 '+last.n+' 夜':journeys[wind?'mill':'trail'].name)}
    ${content}<div class="actions">${btn('continue:'+next,icon('arrow')+go,'primary')}
      ${won&&(watch||wind)?btn('inspect:'+gift,icon(gift)+'查看'+items.get(gift).name,'secondary'):btn('panel:party','安排伙伴','secondary')}
      <div class="pairs">${btn('back','自由探索','link')+btn('home','换一份存档','link')}</div></div>
    </section></article>`;
}
