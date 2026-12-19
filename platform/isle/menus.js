import { icon } from './art.js';
import { trips, journeys } from './catalog.js';
import { briefing, harborHome,merchant,kitchen,lighthouse,harboredPost,harborResult } from './port/panels.js';
import { heading, btn } from './widgets.js';
import { bagScreen } from './bag.js';
import { atlasScreen, paintMap, spacePins } from './atlas.js';
import { partyScreen, closeUp } from './party.js';
import { campScreen, storage, postScreen, endScreen } from './camp.js';

function home(g,u,io){
  const cards=Object.entries(journeys).map(([id,data],i)=>{
    const save=io.check(id);
    const state=save==='bad'?'进度异常 · 查看':save?'第 '+save.days+' 天　'+trips[save.activeTrip].name:'开始旅程';
    return `<section class="journey" style="--tone:${data.color}">
      ${btn('play:'+id,`<div class="cardhero">${icon(id)}<span>0${i+1}　${data.theme}</span></div>
      <h2>${data.name}</h2><p>${data.tease}</p>
      <div class="cardfoot"><b>${save&&save!=='bad'?'继续 · ':''}${state}</b>${icon('arrow')}</div>`,'enter')}
      ${save?btn('reset:'+id,icon('again'),'restart','重新开始'+data.name):''}
    </section>`;
  }).join('');
  return `<main class="landing portLanding">
    <div class="mast"><div class="brand">${icon('dawn')}<span>风车港　·　雾海航线</span></div>
      ${btn('sound',icon('melody')+(io.sound?'声音开':'声音关'),'soundBtn')}</div>
    ${harborHome(io)}
    <div class="isleArchives"><span>旧旅程</span><div class="voyages">${cards}</div></div>
    <footer>主线与旧旅程分开保存　·　${io.local?'进度保存在当前浏览器':'当前浏览器无法存档，关闭会丢失进度'}</footer>
  </main>`;
}
function settings(g,u,io){
  const rows=[
    ['移动','WASD / 方向键','或点地面前往'],['看四周','拖动画面','滚轮拉近拉远'],['交互','F / Tab','附近有多个目标时切换'],
    ['行动','Shift / C','按住奔跑，切换潜行'],['闪避','R / 空格','翻滚、跳跃'],['装备','1 / 2 / 3','短刃、伐木斧、铜尖镐'],
    ['攻击','J / 鼠标左键',g.s.port?'按住攻击，白天可迎战雾狼':'夜里按住连续攻击'],['伙伴','P / Q','查看伙伴、呼唤同行'],['背包','B / 4','查看装备、快捷吃食物'],
    ['地图','M / G','打开地图、前往当前目标'],
  ];
  const quality={high:'精细',mid:'均衡',low:'流畅'};
  return `<article class="panel settings">
    <header class="paneltop">${heading('旅行歇脚处',trips[g.s.activeTrip].name+' · 第 '+g.s.days+' 天','dawn')}
    ${btn('back',icon('close'),'roundBtn close','继续游戏')}</header>
    <div class="settingsGrid">
      <div class="slab options">
        ${btn('back',icon('arrow')+'继续游戏','primary')}
        ${btn('home',icon('switch')+'选择其他旅程','secondary')}
        ${btn('sound',icon('melody')+'声音 · '+(io.sound?'开':'关'),'secondary')}
        ${btn('quality',icon('eye')+'画面 · '+quality[io.quality],'secondary')}
        ${document.fullscreenEnabled?btn('full',icon('full')+(document.fullscreenElement?'退出全屏':'进入全屏'),'secondary'):''}
        ${g.s.night?btn('quit','放弃本夜','link'):''}
        <small>${io.local?'进度已保存在当前浏览器。':'存档不可用，关闭后进度会丢失。'}</small>
        ${btn('reset:'+g.id,'重新开始本趟','link hot')}
      </div>
      <div class="slab guide"><h3>操作</h3>
        <p>触屏用左摇杆移动，右手拖动画面转向。点金色路标可以自动走过去，再推动摇杆就会停下。</p>
        ${rows.map(([name,k,desc])=>`<div><span>${name}</span><strong>${k}</strong><small>${desc}</small></div>`).join('')}
      </div>
    </div></article>`;
}
function confirmation(g,u){
  const quitting=g.menu.type==='quit', id=g.menu.id;
  const name=quitting?'放弃这一夜？':'重新开始「'+trips[id].name+'」？';
  const detail=quitting?(g.s.port?'本夜按失守结算。商船暂避外海，弩台保留，次日可再准备。':'本夜按失守结算。保留灯芯和已收集的物品，可以重新准备。'):'这一趟的岛屿、背包和伙伴进度都会清空，其他旅程保留。';
  return `<article class="panel sheet"><section class="slab">${heading(name)}<p>${detail}</p><div class="actions">
    ${btn('cancel','取消','primary')+btn(quitting?'retreat':'erase:'+id,quitting?'放弃本夜':'清空这一趟并出发','secondary hot')}</div></section></article>`;
}

const pages={home,settings,quit:confirmation,reset:confirmation,bag:bagScreen,map:atlasScreen,party:partyScreen,
  near:closeUp,observe:closeUp,join:closeUp,camp:campScreen,post:postScreen,warehouse:storage,end:endScreen};
const harborPages={brief:briefing,camp:lighthouse,pilot:lighthouse,post:harboredPost,end:harborResult,
  workshop:campScreen,vendor:merchant,cook:kitchen};
export function renderMenu(el,g,u,io,maintain=false){
  const type=g.menu?.type;
  if(!type){
    el.hidden=true;el.replaceChildren();return;
  }
  const scrolling='.slab, .itemGrid, .panel, .roster, .book';
  const previous=maintain?[...el.querySelectorAll(scrolling)].map(e=>[e.scrollTop,e.scrollLeft]):[];
  el.hidden=false;
  el.className='page-'+type;
  el.setAttribute('aria-label',({near:'身边的伙伴',join:'新伙伴',bag:'行囊与装备',map:'地图',party:'伙伴',home:'选择旅程',camp:'营地'})[type]||'旅行');
  const screen=(g.s.port&&harborPages[type])||pages[type];
  el.innerHTML=screen(g,u,io);
  paintMap(el.querySelector('[data-chart]'),g);
  if(type==='map')spacePins();
  if(maintain)[...el.querySelectorAll(scrolling)].forEach((e,i)=>{
    const p=previous[i];if(!p)return;
    e.scrollTop=p[0];e.scrollLeft=p[1];
  });
}
