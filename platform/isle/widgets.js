import { icon } from './art.js';
import { clamp, species, levelOf, items, distance } from './catalog.js';

export const esc = str =>String(str??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export const round = n=>Math.round(n*10)/10;
export const keycap = k=>k?`<kbd>${k}</kbd>`:'';
export function btn(action,text,cls='',title=''){
  return `<button type="button" data-do="${action}" class="${cls}"${title?' aria-label="'+esc(title)+'" title="'+esc(title)+'"':''}>${text}</button>`;
}
export function bar(value,total,cls='hp'){
  return `<span class="meter ${cls}"><i style="width:${clamp(value/total*100,0,100)}%"></i></span>`;
}
export function heading(name,sub='',sign=''){
  return `<div class="heading">${sign?icon(sign):''}<div><h2>${name}</h2>${sub?'<small>'+sub+'</small>':''}</div></div>`;
}
const links={bag:['背包','B'],party:['伙伴','P'],map:['地图','M']};
export function titleTab(g,tab,label,side=''){
  return `<header class="paneltop">${heading(label,'',tab)}<nav>${Object.entries(links).map(([k,[s,key]])=>
    btn('panel:'+k,icon(k)+'<span>'+s+'</span>'+keycap(key),tab===k?'chosen':'',s)).join('')}</nav>${side}
    ${btn('back',icon('close'),'roundBtn close','返回游戏 Esc')}</header>`;
}
export function portrait(id,slot='',wear=''){
  return `<div class="portrait"><div class="seal"></div><canvas data-actor="${id}" data-slot="${slot}" data-wear="${wear}" aria-label="${id==='hero'?'旅人':species[id].name}，拖动旋转"></canvas></div>`;
}
export function lifeline(hp,max,stamina,limit){
  return `<div class="vitals"><div>${icon('heart')}${bar(hp,max)}<b>${Math.ceil(hp)}<em> / ${max}</em></b></div>
    ${limit?`<div>${icon('bolt')}${bar(stamina,limit,'stamina')}<b>${Math.ceil(stamina)}<em> / ${limit}</em></b></div>`:''}</div>`;
}
export function weight(g){
  const st=g.stats;
  return `<span class="weight ${st.heavy?'hot':''}">${icon('weight')}${st.heavy?'超重 ':''}${st.load} / ${st.limit} 斤</span>`;
}
export function line(label,value,change=''){
  return `<div class="stat"><span>${label}</span><b>${value}</b>${change}</div>`;
}
export const label=o=>o?.name||species[o?.id]?.name||'目的地';
export function petLife(p){
  const d=levelOf(p);
  return `<span class="petLife">${bar(p.hp,d.hpMax)}<small>${Math.ceil(p.hp)} / ${d.hpMax}</small></span>`;
}
export function amount(g,id){
  return `<span class="amt">${icon(id)}${items.get(id).name} × ${g.bag.count(id)}</span>`;
}
export function petLabel(p,h){
  return species[p.id].nick+' · '+Math.round(distance(h,p))+' 米';
}
