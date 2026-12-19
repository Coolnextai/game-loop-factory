import { icon } from './art.js';
import { levelOf, items, species, distance, arms, dir8, yawTo } from './catalog.js';
import { heading, btn, titleTab, portrait, bar, line, lifeline, round, petLife, amount } from './widgets.js';
import { close, mood, moods, orders } from './company.js';

export function partyScreen(g,u){
  let p=g.s.pets.find(v=>v.id===u.pet)||g.active||g.s.pets[0];
  u.pet=p.id;
  const d=levelOf(p),near=close(p,g.hero),x=p.xp-(d.level-1)**2*6,needed=d.next-(d.level-1)**2*6;
  const inRange=near?'就在身边':dir8(yawTo(g.hero,p))+' · '+Math.round(distance(g.hero,p))+' 米';
  const cards=g.s.pets.map(r=>{
    const info=levelOf(r);
    return btn('pet:'+r.id,`<span class="avatar">${icon(r.id)}</span><div><h4>${info.nick} <small>${info.level} 级</small></h4>
      <small>${info.name} · ${mood(r,g.hero)}</small>${petLife(r)}</div>`,r===p?'chosen':'');
  }).join('');
  const habitat=Object.keys(species).filter(id=>!g.s.pets.some(v=>v.id===id)).map(id=>{
    const w=g.s.wild.find(v=>v.id===id);
    const title=w.spotted?species[id].name:'未结识';
    return btn('sighting:'+id,`<span class="avatar">${icon(id)}</span><div><h4>${title}</h4><small>${species[id].home}</small></div>`,'unknown '+(w.spotted?'seen':''));
  }).join('');
  const roster=`<aside class="roster slab"><div class="subhead"><h3>伙伴</h3><small>${g.s.pets.length} / 4</small></div>${cards+habitat}</aside>`;
  const xp= d.next?`<div class="exp">${bar(x,needed,'xp')}<b>经验 ${x} / ${needed}</b></div>
    <small>下一级 · 生命 +8　攻击 +3</small>`:'<small>已满级</small>';
  const bio=`<section class="petBio slab" style="--tone:${d.tone}">
    <div class="subhead"><div><small>${d.name}　${d.level} 级</small><h2>${d.nick}</h2></div>
    <div class="right"><b>${mood(p,g.hero)}</b><small>${inRange}</small></div></div>
    ${portrait(p.id)}
    <div class="trait"><h4>${icon('leaf')}${d.gift}</h4><p>${d.info}</p></div>${lifeline(p.hp,d.hpMax)}${xp}
  </section>`;
  const groups=Object.keys(arms).map(k=>btn('order:'+p.id+':'+k,icon('post')+orders[k],p.order===k?'chosen':'')).join('');
  const aid=btn(near?'near:'+p.id:'go:'+p.id,icon(near?'pet':'walk')+(near?'摸摸或喂食':'走到它身边'),'secondary');
  const send=p.id==='pup'&&!g.s.night&&near&&p.order==='follow'?btn('order:pup:courier',icon('bag')+'送材料回营','secondary'):'';
  const follow=g.active&&g.active!==p?'同行 · 换下'+species[g.active.id].nick:'召到身边';
  const arrange=`<section class="orders slab"><div class="subhead"><h3>安排</h3><small>同行 1 位</small></div>
    <div class="profile">${line('攻击',d.damage)}${line('间隔',d.interval+' 秒')}${line('移速',d.speed)}${line('分担',d.load+' 斤')}</div>
    <div class="taskCount">${line('今日照料',[p.fed?'喂过食':'可喂食',p.cared?'摸过头':'可摸头'].join(' · '))}
      ${p.id==='pup'?line('已送达',p.runs+' 趟'):''}${line(g.s.port&&!g.s.night?'白天命中':'本夜命中',p.hits+' 次')}
      <small>随行采集、照料和守灯都能积累经验。</small>
    </div>
    <div class="actions">${p.down?'休养还剩 '+Math.ceil(p.down)+' 秒':p.order==='courier'?'<p>正在运送 '+Object.entries(p.carried).map(([id,n])=>items.get(id).name+' × '+n).join('、')+'，送达后会回来。</p>':
    btn('order:'+p.id+':follow',icon('call')+follow,'primary')+
    '<div class="pairs">'+btn('order:'+p.id+':stay','留在原地',p.order==='stay'?'chosen':'')+btn('order:'+p.id+':home','回营休息',p.order==='home'?'chosen':'')+groups+'</div>'}
    ${aid+send}</div>
  </section>`;
  return `<article class="panel party">${titleTab(g,'party','同行手记')}<div class="partyGrid">${roster+bio+arrange}</div></article>`;
}

export function closeUp(g,u){
  const {type,id}=g.menu;
  const p=[...g.s.wild,...g.s.pets].find(v=>v.id===id);
  const d=levelOf({...p,xp:p.xp||0});
  let actions='', hint='',remark='', title=d.name;
  if(type==='observe'){
    const bait=d.bait;
    hint=moods[p.state]+' · '+round(distance(p,g.hero))+' 米';
    const lacks=!g.bag.count(bait);
    remark=`<div class="wanted">喜欢 ${amount(g,bait)}</div><p>把食物放在脚边，再后退至少 4 米。它吃完才愿意让你轻轻靠近。</p>`;
    actions=btn(lacks?'find:'+bait:'offer:'+id,icon(bait)+(lacks?'去找':'放下')+items.get(bait).name,'primary')+
      btn('back','继续观察','secondary');
  }else if(type==='join'){
    title=d.nick+'记住了你';
    hint='结识伙伴 · '+d.name;
    remark=`<p>${g.active?'让它跟你走，'+species[g.active.id].nick+'会先回营。':'选好安排，之后随时可以在伙伴页调整。'}${id==='hart'?'北峰石门上有一双熟悉的鹿角。':''}</p>`;
    actions=btn('order:'+id+':follow',icon('party')+'一起走','primary')+
      btn('order:'+id+':home','先回营地','secondary')+btn('order:'+id+':stay','留在原地','link');
  }else {
    title=d.nick;hint=d.name+'　'+d.level+' 级 · '+mood(p,g.hero);
    const food=g.s.bag.filter(row=>items.get(row.item).hp);
    const resting=p.down>0;
    remark=`<div class="foodRow"><small>${resting?'喂食能唤醒它':p.fed?'今天已经喂过了':'喂食 · 今日首次经验 +2'}</small><div class="bites">
      ${food.map(({item,n})=>btn('feed:'+item+':'+id,icon(item)+items.get(item).name+' × '+n,'')).join('')||'背包里没有食物'}</div></div>`;
    const ready=p.order==='follow'&&!g.s.night&&id==='pup'&&['wood','ore','star'].some(k=>g.bag.count(k));
    actions=(!resting&&p.order!=='courier'?btn('order:'+id+':pet',icon('pet')+'摸摸头'+(p.cared?'':' · 经验 +1'),'primary'):'')+
      (ready?btn('order:'+id+':courier',icon('bag')+'送全部材料回营','secondary'):'')+
      btn('pet:'+id,'属性与安排'+icon('next'),'link');
  }
  const back=type==='join'?'':btn('back',icon('close'),'roundBtn close','返回游戏');
  return `<article class="panel encounter ${type}" style="--tone:${d.tone}">
    ${back}<div class="sighting">${portrait(id)}<div>${heading(title,hint)}</div></div>
    <div class="animalInfo"><h4>${icon('leaf')}${d.gift}</h4><p>${d.info}</p>
      ${type!=='observe'?lifeline(p.hp,d.hpMax):''}
      <div class="profile">${line(type==='observe'?'生命':'攻击',type==='observe'?d.hpMax:d.damage)}${line('分担',d.load+' 斤')}</div>
      ${remark}<div class="actions">${actions}</div>
    </div>
  </article>`;
}
