// The renderer doesn't advance bodies. All drawing and hit positions refer to
// the same plane; letterbox margins are outside the input surface.
import { createDynamics,planeLevels } from './dynamics.js';

export function mapPointer(rect,size,x,y,clamp=false){
  if(!(rect.width>0&&rect.height>0))return null;
  const uv=[(x-rect.left)/rect.width,(y-rect.top)/rect.height];
  if(!clamp&&uv.some(n=>n<0||n>1))return null;
  return uv.map((v,i)=>Math.max(0,Math.min(1,v))*size[i]);
}
export function planeSave(store,slot,total){
  const key='glf-physics:'+slot;
  let saved;
  try{saved=JSON.parse(store?.getItem(key));}catch{}
  const completed=Number.isInteger(saved?.completed)?Math.max(0,Math.min(total,saved.completed)):0;
  const data={completed,index:0,best:Array(total).fill(null)};
  if(Number.isInteger(saved?.index)&&saved.index>=0&&saved.index<=completed&&saved.index<total)data.index=saved.index;
  for(let i=0;i<completed;i++)if(Number.isFinite(saved?.best?.[i]))data.best[i]=saved.best[i];
  function persist(){try{store?.setItem(key,JSON.stringify(data));}catch{/* storage may be disabled */}}
  return {data,select(i){
    if(!Number.isInteger(i)||i<0||i>data.completed||i>=total)return false;
    data.index=i;persist();return true;
  },finish(value){
    const i=data.index;
    data.completed=Math.max(data.completed,i+1);
    if(Number.isFinite(value))data.best[i]=Math.min(data.best[i]??Infinity,value);
    persist();
  }};
}
function drawPart(g,p,ink){
  g.save();g.globalAlpha*=p.alpha??1;g.beginPath();
  if(p.points){
    for(const [x,y] of p.points)g.lineTo(x,y);
    if(p.fill!=='none')g.closePath();
  }else{
    const [x,y]=p.at||[0,0],[w,h]=Array.isArray(p.r)?p.r:[p.r,p.r];
    g.ellipse(x,y,w,h,0,0,Math.PI*2);
  }
  if(p.fill!=='none'&&(p.fill||!p.stroke)){g.fillStyle=p.fill||ink;g.fill();}
  if(p.stroke){g.strokeStyle=p.stroke;g.lineWidth=p.width??.05;g.stroke();}
  g.restore();
}

export function drawPlane(g,sim,{complete=0,history=[],fx=[],cursor=null,reduced=false}={}){
  const {spec,time}=sim;
  const [w,h]=spec.size,scale=g.canvas.width/w;
  const u=Math.min(w,h)/12;
  g.setTransform(scale,0,0,g.canvas.height/h,0,0);
  const colors=spec.background||['#153451','#091927'];
  const gradient=g.createLinearGradient(0,0,w*.24,h);
  gradient.addColorStop(0,colors[0]);gradient.addColorStop(1,colors[1]);
  g.fillStyle=gradient;g.fillRect(0,0,w,h);
  const accent=spec.accent||'#ffe2a7';
  g.lineCap='round';g.lineJoin='round';
  for(let i=1;i<=(spec.specks||0);i++){
    const t=(reduced?0:time)*.55+i;
    const x=w*((i*.75487766)%1)+.08*u*Math.cos(t),y=h*((i*.56984029)%1)+.08*u*Math.sin(t*.7);
    g.fillStyle=accent;g.globalAlpha=.15+.29*(1+Math.sin(t));
    g.beginPath();g.arc(x,y,(.008+.012*(i%3))*u,0,Math.PI*2);g.fill();
  }
  g.globalAlpha=1;
  function ring(p,r,c,a,weight=.033){
    if(r<=0||a<=0)return;
    g.beginPath();g.arc(...p,r,0,Math.PI*2);
    g.lineWidth=Math.max(1.4/scale,weight*u);g.strokeStyle=c;
    g.globalAlpha=Math.min(1,a);g.stroke();g.globalAlpha=1;
  }
  for(const e of fx){
    const t=time-e.time;
    if(e.type==='pulse'&&!e.speed)ring(e.at,e.radius*(1-(1-Math.min(1,t*3))**2),e.color||accent,1-t*3);
    if(e.type==='flash'&&!reduced&&t<.55){
      const v=t/.55,rad=e.radius*Math.sqrt(v);
      ring(e.at,rad,e.color||accent,.7*(1-v));
      g.fillStyle=e.color||accent;g.globalAlpha=1-v;
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6,rr=rad*(1+.24*Math.cos(i*141));
        g.beginPath();g.arc(e.at[0]+Math.sin(a)*rr,e.at[1]+Math.cos(a)*rr,.04*u,0,Math.PI*2);g.fill();
      }
      g.globalAlpha=1;
    }
  }
  for(const p of sim.pulses){
    const a=Math.min(1,1.7*(1-p.r/p.radius)+.18),color=p.color||accent;
    ring(p.at,p.r,color,a,.041);
    ring(p.at,p.r-.13*u,color,a*.4,.018);
    ring(p.at,p.r-.33*u,color,a*.23,.014);
  }
  for(const b of sim.bodies.filter(b=>!b.wall&&!b.removed).sort((a,b)=>(a.spec.layer??(a.dynamic?1:0))-(b.spec.layer??(b.dynamic?1:0)))){
    const marked=b.marked||b.spec.unlock!=null&&b.spec.unlock<=complete;
    const p=marked&&b.spec.active?{...b.spec,...b.spec.active}:b.spec;
    const [x,y]=b.at;
    const [rx,ry]=p.r?[p.r,p.r]:p.size.map(n=>n/2);
    const ink=p.color||(b.dynamic?'#fff7e4':accent);
    if(p.trail&&!reduced){
      const trail=history[b.index]??=[];
      if(!trail.length||Math.hypot(x-trail.at(-1)[0],y-trail.at(-1)[1])>.017*u)trail.push([x,y,time]);
      while(trail.length&&(time-trail[0][2]>p.trail||trail.length>160))trail.shift();
      g.strokeStyle=ink;
      for(let i=1;i<trail.length;i++){
        const a=1-(time-trail[i-1][2])/p.trail;
        g.globalAlpha=.38*a;g.lineWidth=rx*.7*a;
        g.beginPath();g.moveTo(trail[i-1][0],trail[i-1][1]);g.lineTo(trail[i][0],trail[i][1]);g.stroke();
      }
      g.globalAlpha=1;
    }
    g.save();g.translate(x,y);
    const q=b.rb.rotation();
    const bearing=2*Math.atan2(q.z,q.w);
    if(p.faceVelocity&&b.speed>.02)b.heading=Math.atan2(b.velocity[1],b.velocity[0]);
    g.rotate(p.faceVelocity?b.heading??bearing:bearing);
    if(p.glow){
      const light=g.createRadialGradient(0,0,0,0,0,p.glow);
      light.addColorStop(0,ink+'88');light.addColorStop(1,ink+'00');
      g.fillStyle=light;g.fillRect(-p.glow,-p.glow,p.glow*2,p.glow*2);
    }
    if(p.art){
      g.scale(rx,ry);
      for(const part of spec.art[p.art])drawPart(g,part,ink);
    }else{
      g.beginPath();
      if(p.r)g.arc(0,0,p.r,0,Math.PI*2);
      else g.roundRect(-rx,-ry,2*rx,2*ry,Math.min(rx,ry)*.16);
      g.fillStyle=ink;g.fill();
      if(p.stroke){g.strokeStyle=p.stroke;g.lineWidth=Math.max(.02*u,1.3/scale);g.stroke();}
    }
    g.restore();
    if(p.label){
      g.fillStyle='#fffbec';g.textAlign='center';g.textBaseline='middle';
      g.font='600 '+Math.max(11,Math.round(.21*u*scale))+'px system-ui';
      g.save();g.translate(x,y-ry-.24*u);g.scale(1/scale,1/scale);
      g.shadowBlur=4;g.shadowColor='#000';g.fillText(p.label,0,0);g.restore();
    }
  }
  if(cursor&&!sim.outcome){
    ring(cursor.point,.19*u,accent,.75,.017);
    if(cursor.drag){
      g.strokeStyle=accent;g.lineWidth=.022*u;
      g.beginPath();g.moveTo(...cursor.origin);g.lineTo(...cursor.point);g.stroke();
    }
  }
}

function shortEffect(audio,key){
  if(!audio||audio.state!=='running')return;
  const osc=audio.createOscillator(),volume=audio.createGain(),now=audio.currentTime;
  const [hz,to,t]=({hit:[160,56,.095],tap:[720,300,.065],chime:[1120,1080,.23]})[key];
  osc.frequency.setValueAtTime(hz,now);osc.frequency.exponentialRampToValueAtTime(to,now+t);
  volume.gain.setValueAtTime(.055,now);volume.gain.exponentialRampToValueAtTime(.0001,now+t);
  osc.connect(volume).connect(audio.destination);osc.start();osc.stop(now+t);
}

export function openPhysics(R,camp,slot,store){
  const canvas=document.getElementById('view'),g=canvas.getContext('2d',{alpha:false});
  document.getElementById('curtain')?.remove();
  const root=document.createElement('main');
  root.className='physics-game';
  document.body.append(root);
  // Only static UI structure is markup. Creator strings are always text nodes.
  root.innerHTML=`<header><div><b></b><small></small></div><nav><button class="sound" aria-label="音效">音效开</button><button class="choose">选关</button><button class="retry">重试</button></nav></header>
    <section><div class="readings"></div><div class="playfield"></div><div class="hint" aria-live="polite"></div></section>
    <dialog><div class="sheet"><small></small><h2></h2><p></p><div class="choices"></div><div class="actions"></div></div></dialog>`;
  const el=q=>root.querySelector(q);
  el('header b').textContent=camp.title;
  el('.playfield').append(canvas);
  const all=planeLevels(camp.physics);
  const save=planeSave(store,slot,all.length),{data}=save;
  const dialog=el('dialog'),field=el('.playfield');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let sim,cursor,fx,history,last=0,ended=false,audio,silent=false,readings=[];
  const signals=[],log=ev=>{signals.push(...ev);if(signals.length>160)signals.splice(0,signals.length-160);};
  function enable(){
    if(!audio&&!silent&&sim.spec.rules.some(r=>r.do.some(e=>e.sound))){
      try{audio=new AudioContext();}catch{silent=true;}
    }
    if(!silent&&audio?.state==='suspended')audio.resume().catch(()=>{});
  }
  function fit(){
    const [w,h]=sim.spec.size,box=field.getBoundingClientRect();
    const k=Math.min(box.width/w,box.height/h),pixel=Math.min(2,window.devicePixelRatio||1,2400/Math.max(w*k,h*k));
    canvas.style.width=w*k+'px';canvas.style.height=h*k+'px';
    canvas.width=Math.max(1,Math.round(w*k*pixel));canvas.height=Math.max(1,Math.round(h*k*pixel));
  }
  function showStats(){
    for(const [node,key] of readings){
      const next=String(sim.vars[key]);
      if(node.textContent!==next)node.textContent=next;
    }
    const hint=sim.message||sim.spec.tip||camp.creation?.how||camp.about||'';
    if(el('.hint').textContent!==hint)el('.hint').textContent=hint;
  }
  function start(i){
    if(!save.select(i))return;
    dialog.close();sim?.dispose();
    sim=createDynamics(R,camp.physics,i);cursor=null;last=0;ended=false;fx=[];history=[];signals.length=0;
    const s=sim.spec;
    root.style.setProperty('--highlight',s.accent||'#ffdc91');
    root.style.setProperty('--field',s.background?.[0]||'#153451');
    el('header small').textContent=(all.length>1?(i+1)+' / '+all.length+'　':'')+(s.title||'');
    el('.choose').hidden=all.length<2;
    el('.sound').hidden=!s.rules.some(r=>r.do.some(e=>e.sound));
    el('.readings').replaceChildren();readings=[];
    for(const [key,label] of Object.entries(s.hud)){
      const cell=document.createElement('span'),v=document.createElement('strong');
      cell.textContent=label+' ';cell.append(v);el('.readings').append(cell);readings.push([v,key]);
    }
    if(data.best[i]!=null){
      const cell=document.createElement('span');cell.textContent='最佳 '+data.best[i];el('.readings').append(cell);
    }
    showStats();fit();
    drawPlane(g,sim,{complete:data.completed,history,fx,reduced});
  }
  function cancel(){cursor=null;sim.input({on:'cancel'});}
  function sheet(select=false){
    cancel();
    const i=sim.stage,won=sim.outcome?.result==='won',next=won&&i+1<all.length;
    el('.sheet small').textContent=camp.title+(all.length>1?'　·　'+(i+1)+' / '+all.length:'');
    el('h2').textContent=select?'选择关卡':next?'本关完成':won?'全部完成':'再试一次';
    el('p').textContent=select?'':sim.outcome?.text||sim.spec.title||'';
    const button=(where,text,fn)=>{
      const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;
      el(where).append(b);return b;
    };
    el('.choices').replaceChildren();el('.actions').replaceChildren();
    if(select){
      for(const [i,l] of all.entries()){
        const label=(i+1)+'　'+(l.title||'')+(i<data.completed?'　✓':'')+(data.best[i]!=null?'　最佳 '+data.best[i]:'');
        button('.choices',label,()=>start(i)).disabled=i>data.completed;
      }
      button('.actions','返回',()=>{if(ended)sheet();else dialog.close();});
    }else{
      if(all.length>1)button('.actions','选关',()=>sheet(true));
      button('.actions','重试',()=>start(i));
      if(next)button('.actions','下一关',()=>start(i+1));
    }
    if(!dialog.open)dialog.showModal();
  }
  dialog.oncancel=e=>{if(ended){e.preventDefault();sheet();}};
  el('.sound').onclick=()=>{silent=!silent;el('.sound').textContent=silent?'音效关':'音效开';if(!silent)enable();};
  el('.retry').onclick=()=>start(sim.stage);
  el('.choose').onclick=()=>sheet(true);
  const map=(e,clamp=true)=>mapPointer(canvas.getBoundingClientRect(),sim.spec.size,e.clientX,e.clientY,clamp);
  canvas.onpointerdown=e=>{
    if(cursor||dialog.open||e.button!==0)return;
    const p=map(e,false);if(!p)return;
    e.preventDefault();enable();canvas.setPointerCapture(e.pointerId);
    cursor={id:e.pointerId,origin:p,point:p,x:e.clientX,y:e.clientY,drag:false};
    sim.input({on:'down',point:p});
  };
  function update(e){
    if(!cursor||cursor.id!==e.pointerId)return false;
    cursor.point=map(e);
    if(Math.hypot(e.clientX-cursor.x,e.clientY-cursor.y)>6)cursor.drag=true;
    return true;
  }
  canvas.onpointermove=e=>{if(update(e))sim.input({on:'move',point:cursor.point,origin:cursor.origin});};
  canvas.onpointerup=e=>{
    if(!update(e))return;
    const {point,origin,drag}=cursor;cursor=null;
    sim.input({on:'up',point,origin});
    sim.input({on:drag?'drag':'tap',point,origin});
  };
  canvas.onlostpointercapture=canvas.onpointercancel=e=>{if(cursor?.id===e.pointerId)cancel();};
  function key(e){
    if(dialog.open||e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
    if(!sim.spec.rules.some(r=>['key','hold','keyup'].includes(r.on)&&(!r.key||r.key===e.code)))return;
    e.preventDefault();if(e.type==='keydown')enable();
    sim.input({on:e.type==='keydown'?'key':'keyup',key:e.code});
  }
  window.addEventListener('keydown',key);window.addEventListener('keyup',key);
  window.addEventListener('blur',cancel);
  document.addEventListener('visibilitychange',()=>{cancel();last=0;});
  start(data.index);
  const resize=new ResizeObserver(fit);resize.observe(field);
  function render(now){
    const elapsed=last?Math.min(.1,(now-last)/1000):0;last=now;
    if(!dialog.open&&!document.hidden){
      const ev=sim.advance(elapsed);log(ev);
      for(const e of ev){
        if(e.type==='sound'&&!silent)shortEffect(audio,e.sound);
        if(e.type==='flash'||e.type==='pulse')fx.push(e);
      }
      fx=fx.filter(e=>sim.time-e.time<.56).slice(-96);
      showStats();
      if(!ended&&sim.outcome){
        ended=true;
        if(sim.outcome.result==='won')save.finish(sim.vars[sim.spec.best]);
        sheet();
      }
      drawPlane(g,sim,{complete:data.completed,history,fx,cursor,reduced});
    }
    requestAnimationFrame(render);
  }
  window.__act={ready:true,levelName:camp.name,level:camp,get dynamics(){return sim;},signals};
  if(window.parent!==window)window.workshop={capture:()=>({level:camp.name,physics:sim.snapshot()})};
  requestAnimationFrame(render);
}
