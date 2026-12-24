// Ground marks only. Terrain, buildings, soldiers and lighting stay in view.js.
const gold='#ffda82',ice='#86f6eb',coral='#ff9270',ink='#13292f';
const tau=2*Math.PI;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const dist=([x,y],[u,v])=>Math.hypot(x-u,y-v);
export function drawField({surface,pins,plan,attack,b,orders,units,picking,vacancies,teams,selected,
  centre,staging,pending,leash,origin,project,ground,guard,route,stay,focus,hover,who,battery}){
  const w=innerWidth,h=innerHeight,k=Math.min(devicePixelRatio||1,2),spots=[];
  const ctx=surface.getContext('2d');
  if(surface.width!==Math.round(w*k) || surface.height!==Math.round(h*k)){
    surface.width=Math.round(w*k);surface.height=Math.round(h*k);
  }
  ctx.setTransform(k,0,0,k,0,0);ctx.clearRect(0,0,w,h);
  ctx.lineCap=ctx.lineJoin='round';
  const xy=p=>project(p,true);
  function stroke(color,width=1.6,dash=[]){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);
  }
  function path(ps){
    ctx.beginPath();
    let start=true;
    for(const p of ps){
      if(!p){start=true;continue;}
      if(start)ctx.moveTo(...p);else ctx.lineTo(...p);
      start=false;
    }
  }
  const ring=(p,r)=>Array.from({length:97},(_,i)=>{
    const a=i*tau/96;
    return xy(ground([p[0]+Math.sin(a)*r,p[2]+Math.cos(a)*r]));
  });
  function disc(p,r,color,edge=ink,width=1.6){
    if(!p)return;
    ctx.beginPath();ctx.arc(...p,r,0,tau);
    ctx.fillStyle=color;ctx.fill();
    stroke(edge,width);
  }
  const field=b.fieldArea;
  if(plan && field){
    const ringA=ring(origin,field.near),ringB=ring(origin,field.far);
    if((pending || hover) && !leash){
      // Tint only projected segments. Joining the hidden half across the
      // camera's near plane can otherwise cover the camp with a gold sheet.
      ctx.beginPath();
      for(let i=1;i<ringA.length;i++){
        const q=[ringA[i-1],ringA[i],ringB[i],ringB[i-1]];
        if(q.some(p=>!p))continue;
        ctx.moveTo(...q[0]);for(let j=1;j<4;j++)ctx.lineTo(...q[j]);ctx.closePath();
      }
      ctx.fillStyle='#ffda821f';ctx.fill();
    }
    for(const edge of [ringA,ringB]){
      path(edge);
      stroke('#3728187d',3.6);stroke('#ffdd91cf',1.8,[10,5]);
    }
  }
  // How far they can stand from the banner and still belong to it.
  if(leash){
    path(ring(leash.at,leash.r));
    stroke('#0e2b307d',3.6);stroke('#9ff5dfd0',1.8,[3,7]);
  }
  const forts=orders?.targets() || [];
  if(attack){
    // Union of working tower ranges. Don't stack eight transparent discs
    // over the same patch, or imply line of sight through a roof.
    const armed=forts.filter(t=>t.def.shoots && t.manned!==false);
    for(const t of armed){
      const r=t.def.shoots.r;
      const edge=ring(t.at,r).map((p,i)=>{
        const a=i*tau/96,x=t.at[0]+Math.sin(a)*r,z=t.at[2]+Math.cos(a)*r;
        return armed.some(u=>u!==t && Math.hypot(x-u.at[0],z-u.at[2])<u.def.shoots.r)?null:p;
      });
      path(edge);stroke('#95f4eead',1.5,[4,5]);
    }
    const gun=plan && staging.get(who);
    if(gun && who.squadRole==='battery'){
      path(ring(gun.at,battery.range));stroke('#ffe1a493',1.4,[2,5]);
    }
  }
  function drawRoute(t){
    const enabled=t===selected;
    const cmd=plan?t:(enabled && (focus || route))?{target:focus}:orders.get(orders.leader(t));
    const start=centre(t),bend=(!plan && enabled && route?ground(route):cmd?.via || cmd?.at);
    const end=cmd?.target?.at || cmd?.guide?.ch.feet || origin;
    // An order to stand somewhere ends there, not at the fire.
    const stop=bend && (!plan && enabled && route?stay:cmd?.kind==='hold');
    const points=[start,...(bend?[bend]:[]),...(stop?[]:[end])].map(xy);
    path(points);
    stroke(enabled?'#18252c96':'#20273066',enabled?3.5:2);
    stroke(enabled?gold:'#ffdaa3a8',enabled?2:1.3,[6,6]);
    if(bend)disc(xy(bend),5,gold);
    if(enabled && points[0] && points[1]){
      const [a,c]=points;
      const l=dist(a,c)||1;
      if(l<48)return;
      const x=(c[0]-a[0])/l,y=(c[1]-a[1])/l;
      const head=[c[0]-15*x,c[1]-15*y];
      path([[head[0]-9*x-5*y,head[1]-9*y+5*x],head,[head[0]-9*x+5*y,head[1]-9*y-5*x]]);
      stroke(ink,4);stroke(gold,2);
    }
  }
  if(attack)for(const t of teams)if(t===selected || plan && (t.via || t.target))drawRoute(t);
  if(attack){
    const target=plan?(selected.order==='press'?guard:selected.target):focus;
    for(const obj of [...forts,...(guard?[guard]:[])]){
      const p=xy(obj.at);
      if(!p)continue;
      const main=obj===guard,tower=obj.def?.shoots;
      const active=target===obj,r=main?10:active?8:tower?5:3;
      spots.push({kind:'fort',obj,xy:p,r:main?17:15});
      if(!main && !active && !tower && !obj.def.span){disc(p,2.5,ice);continue;}
      ctx.save();ctx.translate(...p);ctx.rotate(Math.PI/4);
      ctx.fillStyle=active?'#733422':ink;
      ctx.beginPath();ctx.rect(-r*.78,-r*.78,1.56*r,1.56*r);ctx.fill();stroke(active?gold:ice,main || active?2:1.4);
      ctx.restore();
      if(main || tower)disc(p,main?3.4:2,main?gold:ice,ink,.6);
      if(active){ctx.beginPath();ctx.arc(...p,15,0,tau);stroke(gold,2.3,[13,10.56]);}
    }
  }else{
    const bottom=pins.parentElement.querySelector('.field-south').getBoundingClientRect().top-14;
    const edges=[];
    for(const f of units){
      const at=xy(f.ch.feet);
      if(!at)continue;
      const p=[clamp(at[0],17,w-17),clamp(at[1],68,bottom)];
      const chosen=f===focus,edge=dist(p,at)>10,colour=f.side==='hero'?ice:picking?gold:coral;
      if(edge){
        if(edges.some(q=>dist(p,q)<30))continue;
        edges.push(p);
        ctx.save();ctx.translate(...p);ctx.rotate(Math.atan2(at[1]-p[1],at[0]-p[0]));
        path([[-5,-7],[3,0],[-5,7]]);stroke(ink,6);stroke(colour,3);ctx.restore();
      }else disc(p,chosen?11:5,chosen?'#f3763db3':'#132e39cc',colour,2);
      spots.push({kind:'foe',obj:f,xy:p,r:21,edge});
    }
  }
  if(plan){
    for(const {i,at} of vacancies){
      const p=xy(at);
      if(!p)continue;
      disc(p,5,'#142633b3','#f8d898a8',1.4);
      spots.push({kind:'slot',i,xy:p,r:14,team:selected});
    }
    for(const [f,row] of staging){
      const p=xy(row.at);
      if(!p)continue;
      const team=teams.find(t=>t.soldiers.includes(f));
      spots.push({kind:'man',f,xy:p,r:11,team});
      const lifted=pending?.unit.includes(f);
      const active=who===f || lifted;
      ctx.beginPath();ctx.ellipse(...p,active?10:6,active?6:3.8,0,0,tau);
      if(lifted){ctx.fillStyle='#ffdb8fb3';ctx.fill();}
      stroke(ink,active?3:2);stroke(lifted?'#fff9cf':team===selected?gold:coral,active?2:1);
    }
    const first=staging.get(who),c=centre(selected);
    if(first && selected.soldiers.length>1){
      const p=xy(c),q=xy(ground([c[0]+5*Math.sin(first.yaw),c[2]+5*Math.cos(first.yaw)]));
      if(p && q){
        const a=Math.atan2(q[1]-p[1],q[0]-p[0]);
        const l=Math.max(49,dist(p,q));
        const tip=[p[0]+l*Math.cos(a),p[1]+l*Math.sin(a)];
        spots.push({kind:'turn',xy:tip,r:15,team:selected});
        ctx.save();ctx.translate(...tip);ctx.rotate(a);
        path([[-6,9],[5,0],[-6,-9]]);stroke(ink,6);stroke(gold,3);ctx.restore();
      }
    }
  }
  const bottom=pins.parentElement.querySelector('.field-south').getBoundingClientRect().top-20;
  const placed=[];
  for(const pin of pins.children){
    const team=pin.team;
    const at=xy(centre(team)) || [w/2,h+60];
    let x=clamp(at[0],28,w-28);
    const last=plan && team.soldiers.map(f=>staging.get(f)).filter(Boolean).map(r=>xy(r.at)?.[1] || 0);
    let y=clamp(plan?Math.max(at[1],...last)+29:at[1]-34,78,bottom);
    const edge=at[0]<0 || at[0]>w || at[1]<52 || at[1]>bottom+18;
    const free=(a,c)=>placed.every(([u,v])=>Math.abs(a-u)>=51 || Math.abs(c-v)>=40);
    if(!free(x,y)){
      // Fan out crowded flags on both axes. Trying only the next row made
      // a fourth group inaccessible at the top and bottom screen edges.
      search:for(let n=1;n<=placed.length+1;n++)for(let i=-n;i<=n;i++)for(const j of [n-Math.abs(i),Math.abs(i)-n]){
        const a=clamp(x+i*52,28,w-28),c=clamp(y+j*41,78,bottom);
        if(free(a,c)){x=a;y=c;break search;}
      }
    }
    pin.style.transform='translate('+(x-23)+'px,'+(y-18)+'px)';
    pin.classList.toggle('outside',edge);pin.edge=edge;
    pin.style.setProperty('--bearing',Math.atan2(at[1]-y,at[0]-x)+'rad');
    placed.push([x,y]);
    spots.push({kind:'flag',team,xy:[x,y],r:25,edge});
    if(!edge){path([at,[x,y]]);stroke(ink,2.5);stroke(team===selected?gold:coral,1.2);}
  }
  if(hover)disc(hover.xy,14,hover.valid?'#ffcf6630':'#cf221955',hover.valid?gold:coral,2);
  return spots;
}
