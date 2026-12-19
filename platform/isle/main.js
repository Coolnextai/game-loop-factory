import { createView } from './view.js';
import { session } from './session.js';
import { controls } from './controls.js';
import { initHud, paintHud } from './hud.js';
import { renderMenu } from './menus.js';
import { spacePins } from './atlas.js';
import { soundtrack } from './sound.js';
import { trips } from './catalog.js';

const canvas=document.getElementById('world'),menu=document.getElementById('menu'),hud=document.getElementById('hud');
const loading=document.getElementById('loading'),notice=document.getElementById('notice');

function start(){
  const v=createView(canvas),band=soundtrack(),io=session(v,band);
  const readHash=()=>location.hash.slice(1);
  io.play(readHash());v.resize();
  initHud(hud);
  let shown,last=0,clock=0,saved=0,preview=null;
  let shouldDraw=true;
  const controller=controls(io,v,band,apply);
  function refresh(maintain=false){
    if(shown!==io.g.menu){
      controller.drop();v.spin=.46;
      if(io.g.menu)io.save();
    }
    shown=io.g.menu;
    renderMenu(menu,io.g,io.ui,io,maintain);
    preview=menu.querySelector('[data-actor]');
    hud.hidden=!!shown;
    document.body.dataset.page=shown?.type||'play';
    document.body.dataset.trip=io.g.id;
    document.title='风栖岛 · '+(shown?.type==='home'?'灯港守夜':trips[io.g.s.activeTrip].name);
    notice.hidden=io.local||shown?.type==='home';
    notice.textContent='浏览器阻止了存档，关闭后进度会丢失';
    shouldDraw=true;
  }
  function apply(action){
    const previous=io.g.menu;
    io.action(action);
    if(previous||io.g.menu){
      if(previous!==io.g.menu||!action.startsWith('full'))refresh(previous===io.g.menu);
      if(/^make:/.test(action)&&io.g.s.port)menu.querySelector('.recipe')?.scrollTo(0,0);
      if(io.g.menu?.type==='bag'){
        if(/^filter:|^sort$/.test(action))menu.querySelector('.itemGrid')?.scrollTo(0,0);
        if(/^(filter|select|wear|off):/.test(action))menu.querySelector('.detail')?.scrollTo(0,0);
      }
      if(/^(resource|mark|trace|selectGoal)/.test(action))menu.querySelector('.mapPanel')?.scrollTo(0,0);
      band.tap();
    }
    paintHud(io.g,v,io.ui,0,[]);
  }
  function changed(){
    v.resize();spacePins();shouldDraw=true;
  }
  addEventListener('resize',changed);
  document.addEventListener('fullscreenchange',()=>{changed();refresh(true);});
  addEventListener('pagehide',io.save);
  addEventListener('hashchange',()=>{io.play(readHash());refresh();});
  document.addEventListener('visibilitychange',()=>{
    controller.drop();last=0;band.wake();io.save();
    if(document.hidden&&!io.g.menu)apply('panel:settings');
    shouldDraw=true;
  });
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();io.save();loading.hidden=false;
    loading.querySelector('span').textContent='画面暂时中断，已保留进度。重新载入即可继续。';
  });
  canvas.addEventListener('webglcontextrestored',()=>{changed();loading.hidden=true;});
  refresh();
  function frame(timestamp){
    requestAnimationFrame(frame);
    if(document.hidden)return;
    const g=io.g;
    const animated=preview||['home','end','brief'].includes(g.menu?.type);
    if(g.menu&&!shouldDraw&&timestamp-last<(animated?32:120))return;
    const dt=last?Math.min((timestamp-last)/1000,.124):1/60;
    last=timestamp;clock+=dt;
    if(!g.menu){
      const input=controller.input();
      for(let left=dt;left>0;left-=1/60)g.step(Math.min(1/60,left),input);
      if(timestamp-saved>1800||g.dirty){io.save();saved=timestamp;}
    }
    if(shown!==g.menu)refresh();
    const events=g.effects.splice(0);
    if(!g.menu||shouldDraw||animated)v.draw(g,clock,dt,events,preview);
    paintHud(g,v,io.ui,dt,events);
    band.tick(g,events);
    if(!loading.hidden)loading.hidden=true;
    shouldDraw=false;
  }
  requestAnimationFrame(frame);
}
try{start();}catch(error){
  console.error(error);
  loading.querySelector('span').textContent='无法打开岛屿。请检查浏览器是否支持 WebGL 2 和硬件加速。';
}
