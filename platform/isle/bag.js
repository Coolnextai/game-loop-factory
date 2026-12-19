import { icon } from './art.js';
import { items, slots, types, species, levelOf } from './catalog.js';
import { forecast } from './port/waves.js';
import { rates,errand,sides,sideName,towerCost,portInfo } from './port/book.js';
import { titleTab, btn, portrait, bar, lifeline, line, round, weight, keycap } from './widgets.js';
import { close } from './company.js';

const comparisons = [
  ['attack','攻击','attack'],['armor','护甲','armor'],['max','体力上限','bolt'],
  ['sprint','奔跑速度','run',' 米/秒'],['limit','负重上限','weight',' 斤'],['quiet','隐匿','sneak','%'],
];
function changes(g,item,worn) {
  const before=g.stats,after=g.compare(item.id);
  const compare=comparisons.map(([id,label,sign,unit=''])=>{
    if(after[id]===before[id])return '';
    const v=n=>round(n*(id==='quiet'?100:1))+unit;
    return line(icon(sign)+label,v(before[id]),`<strong class="${before[id]<after[id]?'green':'hot'}">→ ${v(after[id])}</strong>`);
  }).join('');
  return `<div class="detailBlock"><h4>${worn?'卸下后':'装备后'} · ${slots[item.slot]}</h4>${compare||'<p>穿戴前后属性相同</p>'}</div>`;
}
function usages(g,id){
  const list=Object.entries(g.blueprints).filter(([r,recipe])=>!g.made(r)&&recipe.need[id]);
  let rows=list.slice(0,g.s.port?list.length:4).map(([,recipe])=>line(recipe.name,'需 '+recipe.need[id]+' 份')).join('');
  if(g.s.port)for(const k of sides){
    const next=(g.s.bolts[k]||0)+1,n=towerCost[next]?.[id];
    if(n)rows+=line(sideName[k]+'口 '+next+' 级弩台','随身 '+n+' 份');
  }
  return rows?'<div class="detailBlock"><h4>'+(g.s.port?'打造与布防':'营火制作')+'</h4>'+rows+'</div>':'';
}

function detail(g,id){
  if(!id)return '<div class="vacant">'+icon('bag')+'这里还没有物品</div>';
  const item=items.get(id), worn=item.slot&&g.hero.slots[item.slot]===id;
  const count=g.bag.count(id), pet=g.s.pets.find(p=>p===g.active&&close(p,g.hero))||g.s.pets.find(p=>close(p,g.hero));
  const end=g.stats;
  let summary='', html='';
  if(item.slot){
    summary=changes(g,item,worn);
    const same=g.hero.slots[item.slot];
    if(same&&!worn)summary+='<p>将换下 '+items.get(same).name+'</p>';
    html=btn(worn?'off:'+item.slot:'wear:'+id,icon(worn?'bag':'check')+(worn?'卸下':'装备')+keycap('E'),'primary');
  }else if(item.hp){
    const heal=Math.min(item.hp,Math.ceil(100-g.hero.hp));
    const restore=Math.min(id==='soup'?end.max:35,Math.ceil(end.max-g.hero.stamina));
    const text=heal||restore?`生命 +${heal} · 体力 +${restore}`:'生命和体力已满';
    summary='<div class="detailBlock"><h4>现在吃下</h4><p>'+text+'</p>';
    if(pet){
      const stats=levelOf(pet),name=stats.nick;
      summary+=line(name,Math.ceil(pet.hp)+' / '+stats.hpMax,pet.fed?'':'<strong class="green">经验 +2</strong>');
      html+=btn('feed:'+id+':'+pet.id,icon('party')+'喂给'+name,'secondary');
    }
    summary+='</div>';
    html=(heal||restore?btn('eat:'+id,icon('feed')+'自己吃'+keycap('E'),'primary'):
      '<button disabled class="secondary">'+icon('feed')+'已吃饱</button>')+html;
    if(g.s.port&&!g.s.night&&g.s.port.meals!==g.s.days&&errand(g.s.days).need[id])
      html+=btn('go:cook',icon('cook')+'禾婶要 '+errand(g.s.days).need[id]+' 份','secondary');
    const wild=g.choices().find(w=>w.kind==='observe'&&species[w.id].bait===id)?.o;
    if(wild)html+=btn('offer:'+wild.id,'放下引来'+species[wild.id].name,'secondary');
  }else if(item.kind==='quest'){
    if(g.s.port){
      const seed=id==='seed';
      html=btn(seed?'go:bench':'go:camp',icon(seed?'hammer':'wick')+(seed?'去铁匠铺种树':'查看灯座与防线'),'primary');
    }else html=btn(g.atCamp?'panel:camp':'go:camp',icon('camp')+(g.atCamp?'前往营火':'带回营地'),'primary');
  }else {
    summary=usages(g,id);
    if(g.s.port){
      const {lead,other}=forecast(g.s.nights+1);
      const front=(id==='fence'||!g.s.bolts[lead])?lead:other;
      if(!g.s.night&&['kit','fence'].includes(id))html=btn('go:'+front,icon('post')+'前往'+(front==='west'?'西':'东')+'岔口','primary');
      else if(!g.s.night){
        html=btn('go:bench',icon('hammer')+'走到铁匠铺','primary');
        if(g.active?.id==='pup'&&close(g.active,g.hero)&&!g.canStore)html+=btn('order:pup:courier',icon('party')+'小岚送原料入库','secondary');
      }
    }else if(!g.atCamp){
      const courier=g.active?.id==='pup'&&close(g.active,g.hero)&&!g.s.night;
      if(courier)html+=btn('order:pup:courier',icon('party')+'小岚运回全部材料','primary');
      html+=btn('go:camp',icon('camp')+'走回营地','secondary');
    }else if(!g.s.night)html+=btn('panel:camp',icon('camp')+'查看制作','primary');
  }
  if(g.s.port&&item.value&&!g.s.night)html+=btn('go:vendor',icon('coin')+'去卖 · 每件 '+Math.floor(item.value*rates(g.s.port).sell)+' 金','secondary');
  if(!item.slot&&item.kind!=='quest'&&g.canStore)html+=btn('store:'+id,icon('bag')+'全部存入箱子','secondary');
  return `<div class="itemHead kind-${item.kind}"><div class="itemBig">${icon(id)}</div><div><small>${types[item.kind]}${worn?' · 已穿戴':item.slot?' · '+slots[item.slot]:' × '+count}</small><h3>${item.name}</h3></div></div>
    <div class="itemFacts"><p>${g.s.port&&portInfo[id]||item.info}</p>${item.mass?line('随身重量',round(item.mass*count)+' 斤'):''}${summary}</div>
    <div class="actions">${html}</div>`;
}
function tile(id,n,sel,where='') {
  const item=items.get(id);
  const name=where?slots[where]:'';
  if(!item)return `<div class="socket empty">${icon(({weapon:'attack',body:'gear',charm:'star'})[where])}<small>${name}</small></div>`;
  const html=`<span class="itemArt">${icon(id)}</span>${n>1?'<b>×'+n+'</b>':''}${where?'<small>'+name+'</small>':''}`;
  return btn('select:'+id,html,`socket kind-${item.kind} ${id===sel?'chosen':''}`,item.name+(n>1?' × '+n:'')+(where?' · 已穿戴':''));
}

export function bagScreen(g,u) {
  const st=g.stats, h=g.hero, worn=h.slots;
  const filter=u.filter||'all';
  const rows=g.s.bag.filter(({item})=>filter==='all'||items.get(item).kind===filter);
  const selected=items.get(u.item),selectedOn=selected?.slot&&worn[selected.slot]===u.item;
  if(!selectedOn&&!rows.some(r=>r.item===u.item)){
    u.item=rows.find(r=>!items.get(r.item).slot)?.item||rows[0]?.item||null;
  }
  const item=items.get(u.item);
  const peek=!!item?.slot&&!Object.values(worn).includes(u.item);
  const active=g.companion?species[g.companion.id].nick:'';
  const categories=Object.entries({all:'全部',...types}).map(([k,s])=>btn('filter:'+k,s,filter===k?'chosen':'')).join('');
  const hero=`<section class="equipment slab">
      <div class="subhead"><h3>${g.s.port?'守灯人':'旅人'}</h3><small>${peek?'预览 · '+item.name:'拖动人物转身'}</small></div>
      <div class="dress"><div class="sockets">${Object.keys(slots).map(k=>tile(worn[k],1,u.item,k)).join('')}</div>
      ${portrait('hero',peek?item.slot:'',peek?item.id:'')}</div>
      ${lifeline(h.hp,100,h.stamina,st.max)}
      <div class="profile">${line(icon('attack')+'攻击',st.attack)}${line(icon('armor')+'护甲',st.armor)}
        ${line(icon('run')+'奔跑',round(st.sprint))}${line(icon('sneak')+'隐匿',st.quiet*100+'%')}</div>
    </section>`;
  const grid=`<section class="contents slab"><div class="subhead"><h3>${g.s.port?g.s.wallet.gold+' 金':'随身物品'}</h3>${weight(g)}</div>
    ${bar(st.load,st.limit,st.heavy?'over':'xp')}<small class="carry">${active?'已计入'+active+'分担的 '+st.extra+' 斤':'当前独自负重'}${st.heavy?' · 无法冲刺':''}</small>
    <nav class="tabs">${categories}</nav>
    <div class="itemGrid">${rows.map(r=>tile(r.item,r.n,u.item)).join('')}${'<span class="socket blank"></span>'.repeat(24-rows.length)}</div>
    <footer><small>${g.s.bag.length} / 24 格</small>${btn('sort',icon('sort')+'整理','link')+btn('warehouse',icon('camp')+'储物箱','link')}</footer>
  </section>`;
  return `<article class="panel bag">${titleTab(g,'bag','行囊与装备')}<div class="bagGrid">${hero+grid}
    <section class="detail slab">${detail(g,u.item)}</section></div></article>`;
}
