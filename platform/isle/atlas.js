import { icon } from './art.js';
import { trips, journeys, species, items, distance, yawTo, dir8, camp } from './catalog.js';
import { locations, land, forest, span, river, width, paths, random, inside } from './island.js';
import { titleTab, btn, label, esc } from './widgets.js';

import { portMap } from './port/guide.js';
import { laneCard } from './port/panels.js';
import { voyage, ships, sides } from './port/book.js';
import { lanes,entry } from './port/waves.js';

const colors={shore:'#dfc580',meadow:'#9bc479',top:'#bfb988',water:'#297e91', shallows:'#4eb9b4',dawn:'#efb55f'};
const size=160, unit=4;
let chart;
const cod=x=>x+size/2;
export function mapPoint(x,y){
  const p={x:x*size-size/2,z:y*size-size/2};
  return inside(p.x,p.z)?p:null;
}

function base(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size*unit;
  const ctx=canvas.getContext('2d'),rng=random(17);
  ctx.scale(unit,unit);
  ctx.fillStyle=colors.water;ctx.fillRect(0,0,size,size);
  for(let i=0;i<320;i++)for(let j=0;j<320;j++){
    const x=i/2-80,z=j/2-80,y=land(x,z);
    if(y<-.87)continue;
    ctx.fillStyle=y<-.47?colors.water:y<.06?colors.shallows:y<.86?colors.shore:y<3.2?colors.meadow:y<5.1?'#88ac6a':y<7.7?'#98a469':colors.top;
    ctx.fillRect(i*.5,j*.5,.6,.6);
  }
  for(let i=0;i<1160;i++){
    const x=rng()*160,z=rng()*160;
    if(land(x-80,z-80)>.06)continue;
    ctx.fillStyle=i%2?'#b0f0cf77':'#6bdbe97b';ctx.fillRect(x,z,1+rng()*3,.24);
  }
  ctx.lineCap='round';ctx.lineJoin='round';
  for(const path of paths){
    ctx.beginPath();
    for(const [x,z] of path)ctx.lineTo(cod(x),cod(z));
    for(const [w,c] of [[1.52,'#9d814e'],[1.12,'#ffe2a3']]){
      ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke();
    }
  }
  for(const t of forest){
    const x=cod(t.x),z=cod(t.z);
    ctx.save();ctx.translate(x,z);ctx.scale(t.s,t.s);
    const shape=()=>{
      ctx.beginPath();ctx.moveTo(-1.25,.36);ctx.lineTo(0,-2.391);ctx.lineTo(1.25,.36);ctx.closePath();ctx.fill();
    };
    ctx.fillStyle='#84663466';ctx.beginPath();ctx.ellipse(.32,.217,1.72,.82,0,0,7);ctx.fill();
    ctx.fillStyle=t.kind==='rock'?'#757569':t.kind==='maple'?'#a65d33':'#256857';shape();
    ctx.translate(-.21,-.29);ctx.scale(.72,.98);
    ctx.fillStyle=t.kind==='rock'?'#c6c5a6':t.kind==='maple'?colors.dawn:'#448663';shape();
    ctx.restore();
  }
  ctx.strokeStyle='#f8e9c349';ctx.lineWidth=.164;
  for(let i=20;i<160;i+=20){
    ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,160);ctx.moveTo(0,i);ctx.lineTo(160,i);ctx.stroke();
  }
  return canvas;
}
export function paintMap(canvas,g){
  if(!canvas)return;
  chart??=base();
  canvas.width=canvas.height=size*unit;
  const ctx=canvas.getContext('2d');ctx.drawImage(chart,0,0);ctx.scale(unit,unit);
  for(const z of span){
    const x=river(z),w=width(z)+2;
    if(z===10&&!g.s.built.bridge){
      ctx.fillStyle=colors.shallows;
      ctx.fillRect(cod(x)-w+2,cod(z)-1.1,2*w-4,2.2);
    }else{
      ctx.fillStyle='#8a4a2b';ctx.fillRect(cod(x)-w,cod(z)-1.6,w*2,3.2);
      ctx.fillStyle='#e18f4d';for(let i=-w;i<w;i+=1.05)ctx.fillRect(cod(x)+i,cod(z)-1.25,.83,2.5);
    }
  }
  if(g.s.port){
    ctx.lineWidth=1.14;
    for(const id of sides){
      const from=entry(id),to=lanes[id];
      ctx.beginPath();ctx.moveTo(cod(from.x),cod(from.z));ctx.lineTo(cod(to.x),cod(to.z));ctx.lineTo(cod(camp.x),cod(camp.z));
      ctx.strokeStyle='#9a3f28';ctx.stroke();
      ctx.lineWidth=.62;ctx.setLineDash([2,1.5]);ctx.strokeStyle='#ffd88a';ctx.stroke();ctx.setLineDash([]);
    }
    for(const f of g.foes){
      if(!f.hp)continue;
      const x=cod(f.x),y=cod(f.z);
      ctx.beginPath();ctx.arc(x,y,2.52,0,2*Math.PI);ctx.fillStyle='#a33728';ctx.fill();
      ctx.font='bold 4px sans-serif';ctx.fillStyle='#fff';ctx.textAlign='center';ctx.fillText('!',x,y+1.42);
    }
  }
  const sel=g.selected||g.task().target;
  for(const o of g.trackable){
    const x=cod(o.x),y=cod(o.z);
    if(!o.n&&!o.gift)continue;
    if(distance(o,g.hero)>22&&o.id!==sel?.id)continue;
    ctx.fillStyle=({wood:'#d18424',ore:'#2795df',berry:'#dc3125',nut:'#874028',fish:'#6ffdfd'})[o.kind]||'#fff6a3';
    ctx.beginPath();ctx.arc(x,y,1.03,0,7);ctx.fill();
    ctx.lineWidth=.368;ctx.strokeStyle='#fff2bc';ctx.stroke();
  }
}

const symbols={camp:'mill',gate:'seed',wreck:'wick',grove:'leaf',crag:'ore',cape:'star',bridge:'wood',west:'post',east:'post'};
export const tripName=id=>journeys[id]?.name||'';
const position=p=>`left:${cod(p.x)*100/size}%;top:${cod(p.z)*100/size}%;`;

function pins(g,sel){
  const near=g.s.wild.filter(w=>w.spotted&&distance(g.hero,w)<25);
  const all=[...(g.s.port?portMap.slice(0,locations.length):locations),...near,...g.s.pets];
  if(sel&&!all.some(o=>o.id===sel.id))all.push(sel);
  const list=all.map(o=>{
    const sign=g.s.port&&o.id==='camp'?'wick':symbols[o.id]||(species[o.id]?o.id:items.has(o.kind)?o.kind:'target');
    const name=o.id==='bridge'&&g.s.built.bridge?'新木桥':label(o);
    const pin=btn('mark:'+(o.id||'point'),icon(sign)+(o.kind&&o.kind!=='post'&&symbols[o.id]&&o.kind!=='bridge'?'<span>'+name+'</span>':''),o===sel?'chosen':'',name);
    return `<div class="mapPin ${o===sel?'active':''}" style="${position(o)}">${pin}</div>`;
  }).join('');
  return list+`<span class="you" style="${position(g.hero)}transform:translate(-50%,-50%) rotate(${g.hero.yaw}rad)">${icon('walk')}</span>`;
}
export function atlasScreen(g,u){
  const task=g.task();
  const sel=(u.mark==='point'?u.point:g.trackable.find(o=>o.id===u.mark))||g.selected||task.target;
  if(!sel.id)u.point=sel;
  const selectedName=sel.id==='bridge'&&g.s.built.bridge?'新木桥':sel.id?label(sel):'标记的位置';
  const details=sel.id==='bridge'&&g.s.built.bridge?'桥已架好，两岸都可通行。':sel.text||species[sel.id]?.home||items.get(sel.kind)?.info||'沿途可以随时停下。';
  const goto=`<div class="mapDest">
    <h3>${selectedName}<small>${dir8(yawTo(g.hero,sel))} · ${Math.ceil(distance(g.hero,sel))} 米</small></h3>
    <p>${details}</p>
    <div class="routeBtns">${btn('go:'+(sel.id||'point'),icon('walk')+'走过去','primary')}
    ${btn('pin:'+(sel.id||'point'),icon('pin')+'仅标记','secondary')}
    ${g.pin?btn('clear','取消标记','link'):''}</div></div>`;
  const stops=['camp','vendor','bench','locker','cook','pilot'];
  const directions=g.s.port?`<div class="guides portGuide">
    <h4>${icon('ship')} 今夜护送 · ${voyage(g.s.nights+1).name}</h4>
    <div class="shipRoute">${ships.map((ship,i)=>'<span class="'+(i<g.s.nights?'moored':i===g.s.nights?'nextShip':'')+'">'+
      icon(i<g.s.nights?'check':'ship')+ship.name+'</span>').join('')}</div>
    <div class="lanes">${laneCard(g,'west')+laneCard(g,'east')}</div>
    ${btn('selectGoal','<div><b>'+task.title+'</b><small>'+task.hint+'</small></div>'+icon('next'),'goalPick')}
    <h4>${icon('home')} 风车港 · 选一处标到图上</h4>
    <div class="pickList portStops">${stops.map((id,i)=>btn('mark:'+id,icon(['wick','vendor','hammer','bag','cook','pilot'][i])+['雾灯','商铺','打造','仓箱','委托','引航员'][i],sel.id===id?'chosen':'' )).join('')}</div>
    <small>红线是夜袭路线，红色叹号是${g.s.night?'正在来袭的夜兽':'雾狼'}。入夜后镇民歇业。</small></div>`:`<div class="guides"><h4>${icon('target')}追踪旅程</h4><div class="traces">
    ${Object.keys(journeys).map(id=>btn('trace:'+id,icon(id)+tripName(id)+(g.completed(id)?icon('check'):''),id===g.s.activeTrip?'chosen':'')).join('')}</div>
    ${btn('selectGoal','<div><b>'+task.title+'</b><small>'+task.hint+'</small></div>'+icon('next'),'goalPick')}
    </div>`;
  const resources=`<div class="finds"><h4>${icon('eye')}寻找最近的</h4><div class="pickList">${['wood','ore','berry','nut','fish','star'].map(id=>btn('resource:'+id,icon(id)+items.get(id).name)).join('')}</div></div>`;
  const journal=`<section class="diary"><h4>旅途记事</h4>${g.s.log.length?g.s.log.map(v=>'<p>'+esc(v)+'</p>').join(''):'<p>'+trips[g.s.activeTrip].intro+'</p>'}</section>`;
  return `<article class="panel atlas">${titleTab(g,'map','风栖岛')}
    <div class="chartGrid"><section class="mapHolder"><div class="chart"><canvas data-chart></canvas>
    <b class="north">北</b>${pins(g,sel)}</div></section>
    <aside class="mapPanel slab">${goto+directions+resources+journal}</aside></div>
    </article>`;
}

// Keep the character arrow and the original world anchor fixed. Offset
// colliding buttons only, retaining a leader to the real destination.
export function spacePins(){
  const chart=document.querySelector('.chart');
  if(!chart||!chart.offsetWidth)return;
  const size=chart.offsetWidth;
  const pins=[...chart.querySelectorAll('.mapPin')];
  const player=chart.querySelector('.you');
  const point=p=>[parseFloat(p.style.left)*size/100,parseFloat(p.style.top)*size/100];
  const [px,py]=point(player);
  const placed=[[px,py,12]];
  for(const el of pins) {
    const [x,y]=point(el),r=el.offsetWidth/2+1;
    let dx=0,dy=0;
    const free=()=>x+dx>r&&x+dx<size-r&&y+dy>r&&y+dy<size-r&&
      !placed.some(([u,v,p])=>Math.hypot(u-x-dx,v-y-dy)<r+p);
    for(let i=0;!free()&&i<260;i++){
      const angle=i*2.4,rad=4*Math.sqrt(i+1);
      dx=Math.cos(angle)*rad;dy=Math.sin(angle)*rad;
    }
    placed.push([x+dx,y+dy,r]);
    const d=Math.hypot(dx,dy);
    el.style.translate=dx+'px '+dy+'px';
    if(d>r){
      el.dataset.shift='';
      el.style.setProperty('--tail',d+'px');
      el.style.setProperty('--dir',Math.atan2(-dy,-dx)+'rad');
    }else delete el.dataset.shift;
  }
}
