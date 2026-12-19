import { icon } from './art.js';
import { placeTag } from '../walk/anchors.js';
import { outsideTown } from './port/guide.js';
import { arms, camp, clamp, distance, items, tools, levelOf, yawTo } from './catalog.js';
import { btn, keycap, round, bar, lifeline, label } from './widgets.js';
import { region } from './island.js';
import { mood, beat, moods } from './company.js';
import { hour,portName,sideName,sides } from './port/book.js';
import { clearSight } from './sight.js';

const $=s=>document.getElementById(s);
function put(el,text){
  if(el.last===text)return;
  el.last=text;el.innerHTML=text;
}
const badge=(name,key,action,title)=>btn(action,icon(name)+keycap(key),'roundBtn',title);
const quickAI=(item,i,count,on)=>btn('quick:'+item,icon(item)+keycap(i)+(count?'<span>×'+count+'</span>':''),
  'quick '+(on?'chosen':''),items.get(item).name);
const circle=(cls,html,action,title)=>btn(action,html,'touchButton '+cls,title);
export function initHud(el){
  el.innerHTML=`<div class="navCorner"><div id="dayLine"></div><div id="objective"></div><div id="goalBtns"></div></div>
    <div class="compass"><div id="location"></div><div class="scale"><div id="ticks"></div></div></div>
    <div id="hotMenu">${badge('bag','B','panel:bag','背包 B')+badge('party','P','panel:party','伙伴 P')+
       badge('map','M','panel:map','地图 M')+badge('menu','Esc','panel:settings','菜单 Esc')}</div>
    <div id="crew"></div>
    <div id="belt"></div>
    <div id="interact"></div>
    <div id="combat"></div>
    <div id="tame"></div>
    <div class="movement"><div id="pad"><i></i></div></div>
    <div class="touchActions">${circle('roll',icon('roll'),'roll','翻滚')+circle('jump',icon('jump'),'jump','跳跃')+
      circle('sprint',icon('run'),'sprint','切换疾跑')+circle('sneak',icon('sneak'),'sneak','切换潜行')+
      circle('sword',icon('attack'),'attack','按住攻击')}</div>
    <div id="hints"></div><div id="floaters"></div><div id="markers"></div>`;
  $('ticks').innerHTML=Array.from({length:25},(_,i)=>`<span>${['北','东北','东','东南','南','西南','西','西北'][(i+4)%8]}</span>`).join('');
  $('markers').innerHTML='<div id="waypoint"></div><div id="nearby"></div><div id="beasts"></div><div id="neighbors"></div>';
}
function health(g){
  const h=g.hero,st=g.stats, pet=g.active||g.s.pets.find(p=>p.order==='courier')||g.s.pets[0];
  const name=h.stun?'倒下 · 正在起身':h.wet?'涉水':st.heavy?'超重':h.crouch?'潜行中':h.running?'奔跑中':g.s.port?'守灯人':'旅人';
  const hero=btn('panel:bag',`<span class="avatar">${icon('hero')}</span>
    <div><header><b>${name}</b><small class="${st.heavy?'hot':''}">${icon('weight')}${st.load} / ${st.limit}</small></header>
    ${lifeline(h.hp,100,h.stamina,st.max)}</div>`,'heroHp','人物与背包');
  if(!pet)return hero;
  const d=levelOf(pet);
  const friend=btn('pet:'+pet.id,`<span class="avatar">${icon(pet.id)}</span><div>
    <header><b>${d.nick}　${d.level} 级</b><small>${mood(pet,h)}</small></header>
    ${lifeline(pet.hp,d.hpMax)}</div>`,'petHp','伙伴与安排');
  return hero+friend;
}
function belt(g){
  const current=g.hero.slots.weapon;
  let html=tools.map((v,i)=>quickAI(v,i+1,0,current===v)).join('');
  const food=g.s.bag.find(a=>items.get(a.item).hp);
  if(food)html+=quickAI(food.item,4,food.n,false);
  html+=btn('call',icon('call')+keycap('Q'),'quick call','呼唤伙伴 Q');
  return html;
}
function objective(g){
  const {title,hint}=g.task();
  return btn('panel:map',`<span>${icon(g.s.night?'watch':g.s.activeTrip)}</span><div><b>${title}</b><small>${hint}</small></div>${icon('next')}`,'quest','旅程目标与地图');
}
function options(g){
  const {select,all}=g.current();
  if(g.bonding)return '';
  if(!select||g.destination||g.tempting&&select.kind!=='touch')return '';
  const list=all.length>1?btn('cycle',keycap('Tab')+icon('switch')+'<b>'+(all.indexOf(select)+1)+'/'+all.length+'</b>','cycle','切换互动目标'):'';
  return list+btn('act:'+select.id,keycap('F')+select.name+(select.kind==='near'?icon('party'):icon('next')),'use');
}
function combat(g){
  const w=g.s.night;
  if(!w)return '';
  const {hp,max,score}=w;
  return `<div class="nightStats">
    <div>${icon('wick')}<b>信号灯</b>${bar(hp,max,hp/max<.31?'over':'xp')}<b>${hp} / ${max}</b></div>
    <small>${g.s.port?'第 '+w.wave+'/3 波　':''}击退 ${score.west+score.east} / ${w.total}<span class="laneTotals">　　西路 ${score.west}　·　东路 ${score.east}</span></small></div>`;
}
function tame(g){
  const w=g.tempting;if(!w)return '';
  let text='', extra='';
  if(w.state==='bait'){
    const d=round(distance(g.hero,w.bait));
    text=d<4?'离开食物　'+d+' / 4 米':w.eating?'正在吃东西…':'等它靠近食物';
    extra=bar(d,4,d<4?'xp':'hp')+'<small>'+(d<4?'后退几步，先别冲刺':'留在原地，保持距离')+'</small>';
  }else if(w.state==='calm'){
    text='愿意靠近了';
    extra='<small>小步走到它身边，再轻抚</small>';
  }else{
    const b=beat(w);
    text='回应心跳　'+w.beats+' / 2';
    extra=`<div class="beat" data-step="${w.beats}"><i style="left:${b.left*100}%;width:${(b.right-b.left)*100}%"></i>
      <b></b></div><small>等指针进入金色区再按，每次按一下</small>${btn('pulse',keycap('F')+'回应心跳','primary')}`;
  }
  return `<div class="tameBox"><header><strong>${text}</strong><small id="timeLeft"></small>${btn('abandon',icon('close'),'leaveAnimal','结束互动，食物不会退回')}</header>${extra}</div>`;
}
function compass(g,v) {
  const yaw=Math.atan2(Math.sin(v.yaw),Math.cos(v.yaw));
  $('ticks').style.transform=`translate(-50%,-50%) translateX(${-yaw*4/Math.PI*72}px)`;
  put($('location'),`${icon(g.s.night?'moon':'sun')} ${g.s.port&&distance(g.hero,{x:0,z:29})<16?portName:region(g.hero,!!g.s.built.bridge)}`);
}

function waypoint(g,v){
  const h=g.hero,w=$('waypoint'),o=g.target;
  const d=o&&distance(o,h);
  w.hidden=!o||d<(o.state?11.8:3.61)||!!g.tempting||!!g.s.night;
  if(w.hidden)return;
  const pos=v.project(o,o.kind==='camp'?3.05:o.state?2.47:1.59);
  const angle=yawTo(h,o)-v.yaw;
  const side=Math.sign(Math.sin(angle))||1;
  let x=pos.visible?pos.x:side>0?innerWidth:0,y=pos.visible?pos.y:innerHeight*.409;
  const edge=innerWidth<500?55:68;
  x=clamp(x,edge,innerWidth-edge);
  y=clamp(y,innerWidth<660?Math.max(190,Math.min(275,innerHeight*.368)):117,innerHeight*.625);
  const avoid=['objective','goalBtns','combat','toast'].map(id=>$(id))
    .filter(el=>!el.hidden&&el.offsetWidth).map(el=>el.getBoundingClientRect());
  const fit=placeTag({x,y:y+4,z:0},edge*2,42,{w:innerWidth,h:innerHeight},avoid);
  if(fit){x=fit.left+edge;y=fit.bottom;}
  w.style.left=x+'px';w.style.top=y+'px';
  const arrow=pos.visible?'':side>0?'right':'left';
  put(w,btn(g.destination?'stop':'walk',`<span class="diamond ${arrow}">${icon(arrow?'next':'target')}</span><span>${g.destination?'前往中':label(o)} · ${Math.ceil(d)}米</span>`,'',g.destination?'停止前往':'走向'+label(o)));
}
function nearby(g,v){
  const h=g.hero,el=$('nearby');
  const w=g.tempting||g.s.wild.find(w=>distance(w,h)<11.8);
  const sel=g.current().select;
  const o=g.tempting||sel?.o||w;
  if(!o||o.order||g.s.night||g.tempting||g.destination||g.target===o&&distance(o,h)>3.61&&!w){el.hidden=true;return;}
  const pt=v.project(o,o.id==='hart'?2.69:o.kind==='camp'?3.12:o.kind==='ore'?2.52:1.78);
  el.hidden=!pt.visible||pt.y<84||pt.y>innerHeight*.74||pt.x<53||pt.x>innerWidth-53;
  if(el.hidden)return;
  let detail='';
  if(w&&w===o)detail=`<span class="mood">${moods[w.state]}</span>${w.fear>.05?bar(w.fear,1,'over'):''}`;
  el.style.left=pt.x+'px';el.style.top=pt.y+'px';
  put(el,`<span>${label(o)}${detail}</span>`);
}

function threats(g,v) {
  const w=g.s.night,el=$('beasts');
  const alive=g.foes.filter(f=>f.hp>0&&(w||distance(f,g.hero)<17));
  const avoid=['objective','hotMenu','crew','belt','interact','combat','toast'].map(id=>$(id))
    .filter(el=>el&&!el.hidden&&el.offsetWidth).map(el=>el.getBoundingClientRect());
  if(g.s.port&&w)for(const btn of $('neighbors').children)if(!btn.hidden)avoid.push(btn.getBoundingClientRect());
  const bounds={w:innerWidth,h:innerHeight};
  while(el.childElementCount>alive.length)el.lastChild.remove();
  alive.forEach((f,i)=>{
    const point=v.project(f,f.big||f.siege?2.64:1.98),front=point.visible;
    let mark=el.children[i];
    if(!mark){mark=document.createElement('div');el.append(mark);}
    const side=Math.sin(yawTo(g.hero,f)-v.yaw)>0;
    mark.className=front?'threat':'offscreen';
    const urgent=f.windup>0||f.big||f.siege||!w;
    const d=distance(f,g.hero);
    if(front&&!urgent&&f.hp===f.max&&d>9){mark.hidden=true;return;}
    const loc=front&&placeTag({...point,z:0},63,urgent?25:8,bounds,avoid);
    mark.hidden=front?(!loc||Math.hypot(loc.left+31-point.x,loc.bottom-point.y)>49):false;
    if(mark.hidden)return;
    if(loc)avoid.push(loc);
    mark.style.left=(front?loc.left+31:side?innerWidth-32:32)+'px';
    mark.style.top=(front?loc.bottom:innerHeight*(.32+i*.048))+'px';
    const name=f.siege?(f.windup?'投石！':'投石兽'):f.windup?'扑击！':f.big?'大夜兽':!w?'雾狼':'';
    put(mark,front?name+bar(f.hp,f.max,'over'):(f.siege?sideName[f.side]+'投石':'')+(side?'►':'◄'));
  });
}

function dayLine(g){
  const {days,port,wallet,nights,night}=g.s;
  if(!port||night||g.tempting)return '';
  return btn('panel:map',`<span>第 ${days} 天</span><b>${icon('clock')}${hour(port)} 夜袭</b>${icon('coin')}${wallet.gold} 金`,
    'tideTime'+(port.remaining<60?' urgent':''),'距离夜袭 '+hour(port)+'，已接 '+nights+' 艘，查看地图');
}
// Use the actual 3D position. Hide names at the edge, behind roofs, while
// an actor is the navigation target or while labels would obscure a control.
function residents(g,v){
  const el=$('neighbors');
  if(g.s.port&&g.s.night){
    const w=g.s.night;
    if(!el.querySelector('.postFlag')){
      el.innerHTML=sides.map(id=>'<div>'+btn('go:'+id,'','postFlag','赶去'+arms[id].name)+'</div>').join('');
    }
    sides.forEach((id,i)=>{
      const node=el.children[i],level=g.s.bolts[id];
      const pt=v.project(arms[id],-.47);
      const danger=w.foes.some(f=>f.side===id&&f.hp&&f.siege);
      const line=sideName[id]+'口 '+(level?level+'级弩':g.s.pets.some(a=>a.order===id)?'驻守':'空岗');
      node.hidden=pt.y<Math.min(125,innerHeight*.28)||pt.y>innerHeight*.73||!pt.visible;
      if(node.hidden)return;
      node.style.left=clamp(pt.x,44,innerWidth-44)+'px';
      node.style.top=pt.y+25+'px';
      node.firstElementChild.classList.toggle('danger',danger);
      node.firstElementChild.textContent=line;
    });
    return;
  }
  if(el.querySelector('.postFlag'))el.replaceChildren();
  if(!g.s.port||g.tempting){
    if(el.childElementCount)el.replaceChildren();
    return;
  }
  const h=g.hero,focus=g.current().select?.id;
  const avoid=['objective','dayLine','goalBtns','waypoint','nearby','hotMenu','crew','belt','interact','toast']
    .map(id=>$(id)).filter(e=>e&&!e.hidden&&e.offsetWidth).map(e=>e.getBoundingClientRect());
  const names=g.world.filter(o=>['resident','forge','vault','post','camp'].includes(o.kind));
  const goal=g.target;
  let i=0;
  for(const o of names.sort((a,b)=>distance(a,h)-distance(b,h))){
    const d=distance(o,h);
    if(d>20||o.id===focus||o.id===goal?.id||o.id==='lockerEast'||!clearSight(g,o,v.yaw))continue;
    const pt=v.project(o,o.kind==='camp'?3.86:o.kind==='post'?3.51:o.kind==='resident'?2.26:1.71);
    if(!pt.visible||pt.y<74||pt.y>innerHeight*.79||pt.x<48||pt.x>innerWidth-48)continue;
    const loc=placeTag({...pt,z:0},88,23,{w:innerWidth,h:innerHeight},avoid);
    if(!loc||Math.hypot(loc.left+44-pt.x,loc.bottom-pt.y)>22)continue;
    let mark=el.children[i++];
    if(!mark){mark=document.createElement('div');el.append(mark);}
    mark.style.left=loc.left+44+'px';mark.style.top=loc.bottom+'px';avoid.push(loc);
    put(mark,btn('go:'+o.id,o.role?o.role+' · '+o.name:o.name,'placeTag'));
    if(i>=(innerWidth<660?3:6))break;
  }
  while(el.childElementCount>i)el.lastChild.remove();
}
const popups=[];
function floaters(v,events,dt) {
  for(const e of events){
    if(!e.text)continue;
    const node=document.createElement('span');
    node.className='fly '+e.name;node.textContent=e.text;
    $('floaters').appendChild(node);popups.push({node,e,life:1});
  }
  for(let i=popups.length-1;i>=0;i--){
    const p=popups[i],pt=v.project(p.e,1.76);
    p.life-=dt*.93;
    if(p.life<=0){p.node.remove();popups.splice(i,1);continue;}
    p.node.hidden=!pt.visible;
    p.node.style.left=pt.x+'px';
    p.node.style.top=pt.y-(1-p.life)*52+'px';
    p.node.style.opacity=Math.min(1,p.life*2);
  }
}
const defaultHints=`<span>${keycap('WASD')}移动</span><span>拖动转向</span><span>${keycap('Shift')}奔跑</span><span>${keycap('空格')}跳</span><span>${keycap('R')}翻滚</span><span>${keycap('C')}潜行</span>`;
export function paintHud(g,v,u,dt,events) {
  const el=$('hud'),toast=$('toast');
  el.hidden=!!g.menu;
  const message=g.menu?u.toast:g.tempting&&!g.tempting.fails?'':g.msg?.text;
  toast.hidden=!message;
  if(message&&message!==toast.textContent)toast.textContent=message;
  if(g.menu)return;
  const night=g.s.night;
  el.classList.toggle('night',!!night);
  el.classList.toggle('inPort',!!g.s.port);
  el.classList.toggle('taming',!!g.tempting);
  el.classList.toggle('bonding',!!g.bonding);
  el.classList.toggle('running',!!u.sprint);
  el.classList.toggle('slow',g.hero.crouch);
  $('edge').classList.toggle('damage',g.hero.flash>.07);
  if(!u.nextHud||u.nextHud<g.s.time||u.nextHud-g.s.time>.2||events.length){
    u.nextHud=g.s.time+.073;
    put($('dayLine'),dayLine(g));
    put($('objective'),objective(g));
    const can=g.target&&distance(g.hero,g.target)>(g.target.state?11.8:3.6);
    const recall=g.s.port&&!g.tempting&&(night?distance(g.hero,camp)>12:g.s.port.remaining<=60&&outsideTown(g.hero))&&g.destination?.id!=='camp';
    const danger=g.s.port&&!night&&g.foes.some(f=>f.alert&&f.hp);
    const tip=night?(g.s.port?'守住两路 · 按住 ':'在灯前拦截 · 按住 ')+keycap('J')+' 或攻击':
      danger?keycap('J')+' 攻击　'+keycap('R')+' 翻滚　冲出领地可脱身':g.destination?'手动移动会停止前往':defaultHints;
    put($('hints'),g.tempting?'':tip);
    put($('goalBtns'),recall?btn('go:camp',icon('wick')+'赶回港口','goBtn returnPort'):night||g.tempting||!can?'':btn(g.destination?'stop':'walk',
      (g.destination?icon('pause')+'停下':icon('walk')+'前往 '+label(g.target))+keycap('G'),'goBtn'));
    put($('crew'),health(g));put($('belt'),belt(g));put($('interact'),options(g));
    put($('combat'),combat(g));put($('tame'),tame(g));
    if(g.tempting)$('timeLeft').textContent=Math.max(0,Math.ceil(g.tempting.clock))+' 秒';
  }
  if(g.bonding){
    const needle=el.querySelector('.beat b');
    if(needle)needle.style.left=beat(g.bonding).value*100+'%';
  }
  if(!night)compass(g,v);
  waypoint(g,v);nearby(g,v);residents(g,v);threats(g,v);floaters(v,events,dt);
}
