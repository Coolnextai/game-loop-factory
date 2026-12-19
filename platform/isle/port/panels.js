import { btn,heading,line,weight,bar } from '../widgets.js';
import { icon } from '../art.js';
import { items,arms,species,labelCost } from '../catalog.js';
import { station,sides,sideName,voyage,errand,bounty,extraShield,towerCost,towerStats,hour,supplyLeft,equipment,prices,ships } from './book.js';
import { market,hasMeal,lineStatus,lampLife,assignment } from './town.js';
import { forecast,attackNote } from './waves.js';

const close=()=>btn('back',icon('close'),'roundBtn close','返回游戏');
const coin=n=>'<b class="goldCount">'+icon('coin')+n+' 金</b>';
const go=(id,text,kind='secondary')=>btn('go:'+id,icon('walk')+text,kind);
const quote=(id,words)=>{
  const person=station(id);
  return `<div class="voice v-${id}"><span>${icon(id)}</span><div><b>${person.name}　<small>${person.role}</small></b><p>${words}</p></div></div>`;
};
const page=(head,body,cls='')=>`<article class="panel portSheet ${cls}"><header class="paneltop">${head}${close()}</header>${body}</article>`;
const counter=g=>coin(g.s.wallet.gold);
export function harborHome(io){
  const s=io.check('harbor'),bad=s==='bad',playing=s&&!bad;
  const label=bad?'查看进度':playing?'继续守灯 · 第 '+s.days+' 天':'开始守灯';
  return `<section class="portTitle intro">
    <div class="portSeal">${icon('post')} 守灯人手记 <i></i> 动作塔防</div>
    <h1>风栖岛</h1>
    <h2><i></i>灯港守夜<i></i></h2>
    <p>白天备料建塔，入夜守住雾灯。<br>三艘归船，等你的灯火引路。</p>
    <div class="sailOut">${btn('play:harbor',icon('wick')+label+icon('arrow'),'primary embark')}
    ${s?btn('reset:harbor',icon('again'),'soundBtn','重新开始灯港守夜'):''}</div>
  </section>`;
}

export function briefing(g){
  const {ship,lead}=forecast(g.s.nights+1);
  const have=g.quantity('ore'),need=equipment.kit.need.ore;
  return `<article class="panel harborCall">
    <div class="signalRibbon">${icon('ship')} 动作塔防　·　风车港的第一夜</div>
    <h2>守住雾灯，接回${ship.name}</h2>
    ${quote('pilot',ship.caller+'夜兽要毁灯，'+sideName[lead]+'口的投石兽在远处就能砸到。先给那边架一座弩台，你和小岚守灯下。')}
    <div class="starter"><span>${icon('ore')}蓝晶 ${have} / ${need}</span>${icon('next')}<span>${icon('hammer')}打造弩机</span>${icon('next')}<span>${icon('post')}${sideName[lead]}口架弩</span></div>
    <p>还差 ${need-have} 块蓝晶。手里有 ${g.s.wallet.gold} 金，先去哪里？</p>
    <div class="chooseWay">${btn('begin:buy','去镇上买 · '+prices.ore+' 金','primary')+btn('begin:mine','去西崖采 · 有雾狼','secondary')}</div>
    <div class="lastLine"><small>${icon('clock')} 天黑自动迎敌 · 打开菜单暂停</small>${btn('begin:free','自己走走','link')}</div>
  </article>`;
}

export function laneCard(g,id){
  const s=g.s,{fronts,lead}=forecast(s.nights+1);
  const {count,siege}=fronts[id],status=lineStatus(g,id);
  const heading=`<span>${icon('post')} ${sideName[id]}口 ${lead===id?'<i>先攻</i>':''}</span>`;
  const info=`<b>${count} 只${siege?' · 投石兽 '+siege:' · 近战'}</b><small>${status}</small>`;
  return btn('go:'+id,heading+info,'laneChoice'+(lead===id?' lead':''),'前往'+arms[id].name+'，'+status);
}
export function lighthouse(g){
  const s=g.s,w=s.night,{ship,lead}=forecast(s.nights+1);
  const ready=s.bolts[lead]||assignment(g,lead);
  const reason=w?'灯不能熄！投石兽停在岔口，先去拦它。':
    (s.port.supply==='late'?ship.name+'在外海躲过了风浪。今晚再接一次。':ship.caller);
  const note=s.nights>=2?'路口能升级弩台。铁船带来的钢轮可以用来装三级弩，木障能挡下部分投石。':
    s.nights?'东口也有投石兽了。补一座弩台，你和伙伴各守一路也行。':
    '弩台先打投石兽。你守灯下拦截漏网的夜兽，小岚能和弩台守同一边。';
  const actions=w?btn('back','继续迎战','primary')+btn('quit','放弃本夜','link'):
    btn('light',icon('moon')+(ready?'点灯 · 提前入夜':'空岗迎战 · 提前入夜'),'primary');
  const headingText=w?'第 '+s.days+' 夜 · 守住雾灯':'今夜接回'+ship.name;
  return page(heading(headingText,ship.freight+' · '+(w?'战斗暂停':'距夜袭 '+hour(s.port)),'wick'),
    `${quote('pilot',reason)}
    <div class="lanes">${sides.map(id=>laneCard(g,id)).join('')}</div>
    <p>${note}</p>
    ${line('信号灯'+(hasMeal(s)?' · 已加护板':''),w?w.hp+' / '+w.max:lampLife(s)+' 点')}
    <div class="portActions">${actions}${btn('panel:party',icon('party')+'派驻伙伴','secondary')}</div>
    ${w?'':'<div class="portLinks">'+go('bench','去打造','link')+go('locker','去仓箱','link')+go('cook','帮禾婶','link')+'</div>'}`);
}

export function merchant(g,u){
  const shop=market(g),s=g.s,p=s.port,sell=u.tradeTab==='sell';
  const local=supplyLeft(s,'ore')?'这是店里最后一块蓝晶。你也能去西崖挖矿，跟雾狼抢。':
    '蓝晶卖完了。想架弩，就去对面的铁匠铺。要再挖矿，西崖可得留神。';
  const dialogue=({local,late:'昨晚没能靠岸，蓝晶断货了。西崖还有矿，我照常收你带回来的东西。',docked:voyage(s.nights).name+'卸了货！新到的蓝晶和浓汤都在这儿，趁早挑。'})[p.supply];
  const goods=sell?s.bag.filter(r=>shop.sellPrice(r.item)>0):shop.stock();
  const rows=goods.map(({item,n})=>{
    const price=sell?shop.sellPrice(item):shop.buyPrice(item);
    const why=sell?'':shop.whyNotBuy(item);
    const act=(sell?'sell:':'buy:')+item;
    const text=why?(!n?'售完':s.wallet.gold<price?'钱不够':'背包满'):(sell?'卖 1':'买 1');
    return `<div class="tradeRow">
      ${icon(item)}<div><b>${items.get(item).name}</b><small>${sell?'随身 '+n:'余 '+n+'　随身 '+g.bag.count(item)}</small></div>
      ${coin(price)}${why?'<button disabled class="secondary">'+text+'</button>':btn(act,text,'secondary',(sell?'卖出':'买入')+items.get(item).name)}
    </div>`;
  }).join('');
  const goal=g.task().target;
  const next=goal.id==='bench'?go('bench','去铁匠铺造弩','primary'):goal.id==='vendor'?
    btn('mine',icon('pick')+'去西崖采矿','secondary'):go(goal.id,'前往'+goal.name,'primary');
  return page(heading('潮汐杂货铺','每次买卖一件，价格按件计算','vendor')+counter(g),
    `${quote('vendor',dialogue)}
    <div class="marketNav"><div class="pairs">${btn('shelf:buy','买入',sell?'':'chosen')+btn('shelf:sell','卖出',sell?'chosen':'')}</div>${weight(g)}</div>
    <div class="stockList slab">${rows||'<p>背包里没有可出售的东西。装备和信物会留在身上。</p>'}</div>
    <div class="portActions">${next}${btn('panel:bag',icon('bag')+'整理背包','secondary')}</div>`,'marketSheet');
}

export function kitchen(g){
  const s=g.s,job=errand(s.days),done=hasMeal(s);
  const [item,n]=Object.entries(job.need)[0],have=g.quantity(item);
  const status=done?'两路都吃上热饭了。守卫们给灯座加了护板，明早再来吧。':
    (s.port.supply==='late'?'补给还在海上，这顿饭就靠你了。':'')+job.why;
  const choice=done?go('camp','回灯下查看','primary'):
    have>=n?btn('deliver',icon('check')+'交给禾婶 · '+labelCost(job.need),'primary'):go(g.nearest(item)?.id||'vendor','去找'+items.get(item).name,'primary');
  return page(heading('今日委托 · '+job.meal,'第 '+s.days+' 天　'+(done?'已送达':'备餐中'),'cook')+counter(g),
    `${quote('cook',status)}
      <div class="slab requestGoods">${icon(item)}<div><h3>${items.get(item).name} × ${n}</h3>
      <small>背包 ${g.bag.count(item)}　仓箱 ${s.store[item]||0}</small>
      ${bar(done?n:have,n,'xp')}</div>${done?icon('check'):''}</div>
      ${line('报酬',bounty+' 金')+line('今晚灯火上限','+'+extraShield)}
      ${choice}`);
}

export function harboredPost(g){
  const id=g.menu.id,s=g.s,p=s.port;
  const {fronts,other,lead}=forecast(s.nights+1),{count,siege}=fronts[id];
  const pet=s.pets.find(o=>o.order===id),level=s.bolts[id]||0;
  const buy=towerCost[level+1],up=level===2&&s.nights<2;
  const missing=buy&&Object.keys(buy).find(k=>g.bag.count(k)<buy[k]);
  const title=level?level+' 级弩台':'安装弩台';
  const actions=[];
  if(!s.night){
    if(buy&&!up){
      const cmd=missing?((s.store[missing]||0)?go('locker','去仓箱取'+items.get(missing).name):
        missing==='kit'?go('bench','去打造弩机'):btn('find:'+missing,'去找'+items.get(missing).name,'secondary')):
        btn('tower:'+id,icon('kit')+(level?'升至 '+(level+1)+' 级':'安装弩台')+' · '+labelCost(buy),'primary');
      actions.push(cmd);
    }
    if(!p.fences[id]&&g.bag.count('fence'))actions.push(btn('fence:'+id,icon('fence')+'竖起木障 · 1 道','secondary'));
    if(level===1){
      const swap=!s.nights&&p.supply==='late'&&id!==lead&&!s.bolts[lead];
      const move=btn('moveTower:'+id,'取回弩机换路',swap?'primary':'link');
      if(swap)actions.unshift(move);else actions.push(move);
    }
  }
  const friends=pet?btn('order:'+pet.id+':follow',icon(pet.id)+'召回'+species[pet.id].nick,'secondary'):
    s.pets.filter(a=>!a.down&&a.order!=='courier').map(a=>btn('order:'+a.id+':'+id,icon(a.id)+'派'+species[a.id].nick+'驻守','secondary')).join('');
  const goal=lead===id?other:lead;
  return page(heading(arms[id].name,lineStatus(g,id),'post'),
    `<div class="slab postRead">
      <h4>${icon('moon')} 今夜 ${count} 只　${siege?'投石兽 × '+siege:'近战来袭'}</h4>
      <p>${siege?'投石兽停在这里就能砸灯。弩台会优先射它。':'夜兽会直扑灯座。弩台和伙伴可以一起守。'}</p>
      ${line(title,level?'伤害 '+towerStats[level].damage+' · 每 '+towerStats[level].delay+' 秒':'需随身带 1 台弩机')}
      ${up?'<small>砾金号运回精铁后，才能升到三级。</small>':level&&buy?'<small>升级需随身携带 '+labelCost(buy)+'</small>':''}
      ${p.fences[id]?'<small>木障生效中 · 减速并削弱投石，天亮损耗</small>':''}
    </div>
    ${actions.length?'<div class="stackBtns">'+actions.join('')+'</div>':''}
    <div class="portActions">${friends}</div>
    <div class="portLinks">${go(goal,'去'+sideName[goal]+'口','link')+go('camp','回信号灯','link')}</div>`);
}

export function harborResult(g){
  const s=g.s,r=s.last,ship=voyage(r.n);
  const reward=Object.entries(r.cargo).map(([k,v])=>items.get(k).name+' × '+v).join('、');
  const first=r.first?sideName[r.first.side]+'路第 '+r.first.at+' 秒'+(r.first.siege?'投石击中灯座':'突破了防线'):'没有夜兽伤到灯座';
  const leak=r.leaks.east>r.leaks.west?'east':'west';
  const withdrew=!r.held&&r.health>0;
  const tip=r.held?ship.arrived:(withdrew?'守卫撤离，船退回外海。':'灯熄了，船退回外海。')+
    '麦叔的蓝晶断货了。'+(Object.keys(r.levels).length?'弩台保留，':'')+'明晚再接。';
  const lineReview=sides.map(k=>{
    const pet=r.posts.find(a=>a.order===k);
    return `<div><b>${sideName[k]}路</b>
      <span>${r.levels[k]?r.levels[k]+' 级弩 · '+r.towerHits[k]+' 次命中':'无弩台'}${pet?' · '+species[pet.id].nick:''}</span>
      <strong class="${r.leaks[k]?'hot':'green'}">${r.leaks[k]?'−'+r.leaks[k]:'无损'}</strong></div>`;
  }).join('');
  const next=r.held?(r.n===ships.length?'三船归港 · 下一程护送商队':voyage(s.nights+1).name+' · '+attackNote(s.nights+1)):
    withdrew?'在港里重新备战':(r.stones?'投石损失 '+r.stones+' 灯火 · 到岔口拦截':sideName[leak]+'口漏得多，增派伙伴或架弩');
  const friend=s.pets.filter(a=>r.pets[a.id]).map(a=>species[a.id].nick+' '+r.pets[a.id]).join(' · ');
  const title=ship.name+(r.held?'靠港了':'未能靠岸');
  const report=`<div class="voyageResult">
    <small>第 ${r.day} 夜　·　${r.secs} 秒　·　灯火 ${r.health} / ${r.max}</small>
    <h2>${icon('ship')} ${title}</h2><p>${tip}</p>
    <div class="laneReview">${lineReview}</div>
    <small>命中　你 ${r.hits} ${friend?' · '+friend:''}　|　${first}</small>
    <p class="portPay">${r.gold?coin(r.gold)+(r.held?'护航报酬':'应急金'):'保留随身物品'}${reward?' · 入库 '+reward:''}${r.held&&r.n===1?' · 获得守夜徽章':''}</p>
    <h4>第 ${s.days} 天　${next}</h4>
    <small>${r.held?voyage(s.nights+1).caller:g.task().title+' · '+g.task().hint}</small>
    </div>`;
  const inspect=r.held&&r.n===1?btn('inspect:medal','查看徽章','secondary'):'';
  return `<article class="panel outcome portReport"><section class="slab">${report}
    <div class="portActions">${btn('newday',icon('dawn')+'回到镇上','primary')+inspect}</div>
  </section></article>`;
}
