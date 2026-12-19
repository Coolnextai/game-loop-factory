import { mapPoint } from './atlas.js';
import { clamp, items, distance } from './catalog.js';

const actions={KeyB:'panel:bag',KeyP:'panel:party',KeyM:'panel:map',KeyQ:'call',KeyG:'walk',
  Space:'jump',KeyR:'roll',KeyF:'act',KeyC:'sneak',Tab:'cycle',Digit1:'quick:blade',Digit2:'quick:axe',Digit3:'quick:pick'};
const motion=['KeyW','KeyS','KeyD','KeyA','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyJ','ShiftLeft','ShiftRight'];
// A brief press can fall between frames or while the pick is returning.
// Remember only one press, and cancel it on a roll, stun, blur or menu.
export function attackInput(){
  let pending=false;
  return {
    tap(){pending=true;},
    clear(){pending=false;},
    read(g,held){
      const h=g.hero;
      if(h.roll||h.stun){pending=false;return held;}
      if(g.s.port&&h.busy>0&&h.pose==='gather')return false;
      const strike=pending||held;
      pending=false;
      return strike;
    },
  };
}

export function controls(io,v,band,apply){
  const canvas=document.getElementById('world');
  const pad=document.getElementById('pad'),thumb=pad.querySelector('i');
  const keys=new Set(),attacks=new Set();
  const strikes=attackInput();
  const swing=e=>{strikes.tap();attacks.add(e.pointerId);};
  let drag=null,stick=null,model=null,dx=0,dy=0;
  const drop=()=>{
    keys.clear();attacks.clear();strikes.clear();drag=null;stick=null;model=null;
    thumb.style.transform='none';dx=dy=0;
  };
  addEventListener('blur',drop);
  addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;
    band.wake();
    const c=e.code,m=io.g.menu?.type;
    if(m){
      if(e.repeat)return;
      if(m==='brief'&&(c==='Enter'||c==='KeyF')){apply('begin:buy');e.preventDefault();}
      else if(c==='Escape'){apply('back');e.preventDefault();}
      else if(['KeyP','KeyM','KeyB'].includes(c)&&!['home','end','join','reset','quit'].includes(m)){apply(actions[c]);e.preventDefault();}
      else if(c==='KeyE'&&m==='bag'){apply('use');e.preventDefault();}
      return;
    }
    if(motion.includes(c)){
      if(c==='KeyJ'&&!e.repeat)strikes.tap();
      keys.add(c);e.preventDefault();return;
    }
    if(c==='Escape'){
      e.preventDefault();if(!e.repeat)apply('panel:settings');return;
    }
    if(c==='Digit4'){
      const food=io.g.s.bag.find(r=>items.get(r.item).hp);
      if(!e.repeat&&food)apply('quick:'+food.item);
      e.preventDefault();return;
    }
    if(actions[c]){
      e.preventDefault();if(e.repeat)return;
      const cmd=c==='KeyG'&&io.g.destination?'stop':c==='KeyF'&&io.g.bonding?'pulse':actions[c];
      apply(cmd);
    }
  });
  addEventListener('keyup',e=>keys.delete(e.code));
  addEventListener('pointerdown',e=>{
    band.wake();
    if(e.pointerType==='touch')document.body.classList.add('touch');
    if(e.target===canvas&&!io.g.menu){
      canvas.setPointerCapture(e.pointerId);
      const danger=io.g.s.port&&io.g.foes.some(f=>f.alert&&f.hp>0&&distance(f,io.g.hero)<9);
      if(e.button===0&&(io.g.s.night||danger)&&e.pointerType!=='touch'){swing(e);return;}
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,a:v.yaw,b:v.pitch,moved:false,main:e.button===0};
      return;
    }
    if(e.target.closest('[data-do="attack"]')){
      swing(e);e.target.setPointerCapture(e.pointerId);return;
    }
    if(e.target.matches('[data-actor]')){
      e.target.setPointerCapture(e.pointerId);
      model={id:e.pointerId,x:e.clientX,a:v.spin};
    }
    if(e.target.closest('#pad')){
      pad.setPointerCapture(e.pointerId);
      stick=e.pointerId;
      update(e);
    }
  });
  function update(e){
    if(stick===e.pointerId){
      const b=pad.getBoundingClientRect();
      const x=e.clientX-b.x-b.width/2,y=e.clientY-b.y-b.height/2;
      const r=b.width*.36,d=Math.max(r,Math.hypot(x,y));
      dx=x/d;dy=y/d;
      thumb.style.transform=`translate(${dx*r}px,${dy*r}px)`;
    }
    if(model?.id===e.pointerId)v.spin=model.a-(e.clientX-model.x)*.018;
    if(drag?.id!==e.pointerId)return;
    const x=e.clientX-drag.x,y=e.clientY-drag.y;
    if(Math.hypot(x,y)>5||drag.moved){
      drag.moved=true;
      v.yaw=drag.a+x*(e.pointerType==='touch'?.0081:.0056);
      v.pitch=clamp(drag.b+y*.0047,-.017,.99);
      v.manual=3.6;
    }
  }
  addEventListener('pointermove',update);
  function up(e){
    attacks.delete(e.pointerId);
    if(e.pointerId===stick){stick=null;dx=dy=0;thumb.style.transform='none';}
    if(e.pointerId===model?.id)model=null;
    if(drag?.id!==e.pointerId)return;
    const d=drag;drag=null;
    if(e.type!=='pointerup'||d.moved||!d.main||io.g.menu||io.g.bonding)return;
    const g=io.g;
    const objects=[];
    for(const o of g.trackable){
      const height=o.order?.61:o.state?1:o.kind==='camp'?1.71:o.kind==='resident'?1.31:o.kind==='wood'?1.23:o.kind==='ore'?1:.52;
      const pt=v.project(o,height);
      if(!pt.visible)continue;
      const diff=Math.hypot(pt.x-e.clientX,pt.y-e.clientY);
      if(diff<(distance(o,g.hero)<4?49:25))objects.push({o,diff});
    }
    const o=objects.sort((a,b)=>a.diff-b.diff)[0]?.o;
    if(o){
      if(g.choices().some(a=>a.id===o.id))apply('act:'+o.id);
      else apply('go:'+o.id);
      return;
    }
    const pos=v.where(e.clientX,e.clientY);
    if(pos){io.ui.point=pos;apply('go:point');}
  }
  addEventListener('pointerup',up);
  addEventListener('pointercancel',up);
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('wheel',e=>{
    if(io.g.menu)return;
    e.preventDefault();v.zoom=clamp(v.zoom+Math.sign(e.deltaY)*.59,3.15,9.41);
  },{passive:false});
  document.addEventListener('click',e=>{
    const action=e.target.closest('[data-do]')?.dataset.do;
    if(e.target.matches('[data-chart]')){
      const b=e.target.getBoundingClientRect(),p=mapPoint((e.clientX-b.x)/b.width,(e.clientY-b.y)/b.height);
      if(p){io.ui.point=p;apply('mark:point');}
      else io.notify('这里是海面，选岛上的位置吧。');
    }else if(action&&action!=='attack')apply(action);
    else if(e.target.id==='menu'&&io.g.menu?.type!=='home'&&!['reset','quit','end','join','brief'].includes(io.g.menu?.type))apply('back');
  });
  if(matchMedia('(pointer: coarse)').matches)document.body.classList.add('touch');
  function input(){
    const held=(a,b)=>Number(keys.has(a)||keys.has(b));
    const x=dx+held('KeyD','ArrowRight')-held('KeyA','ArrowLeft');
    const z=dy+held('KeyS','ArrowDown')-held('KeyW','ArrowUp'),strength=Math.hypot(x,z);
    const attack=strikes.read(io.g,keys.has('KeyJ')||!!attacks.size);
    return {angle:strength>.138?v.yaw+Math.atan2(x,-z):null,power:Math.min(1,strength),
      attack,sprint:!!(io.ui.sprint||held('ShiftLeft','ShiftRight'))};
  }
  return {drop,input};
}
