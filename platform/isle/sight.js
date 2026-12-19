import { distance } from './catalog.js';
import { height, land, nearby, inside } from './island.js';

// Canopies can fade. Trunks, rock and buildings still block an interaction.
export function clearSight(g,o,angle=g.hero.yaw,h=g.hero){
  const d=distance(h,o);
  if(d<.58)return true;
  const dx=(o.x-h.x)/d,dz=(o.z-h.z)/d;
  if(dx*Math.sin(angle)-dz*Math.cos(angle)<-.34)return false;
  const bridge=g.s.built.bridge;
  const a=height(h.x,h.z,bridge)+(h.crouch?1.16:1.63);
  const b=height(o.x,o.z,bridge)+(o.kind==='track'?.18:o.kind==='wood'?1.31:o.id==='hart'?1.54:.83);
  for(let i=.35;i<d-.24;i+=.24) {
    const x=h.x+dx*i,z=h.z+dz*i,y=a+(b-a)*i/d;
    if(land(x,z)>y+.06)return false;
    let blocked=false;
    nearby(x,z,t=>{
      if(blocked||t.id===o.id||t.kind==='tree'&&!g.s.built.tree)return;
      if(Math.hypot(t.x-x,t.z-z)>t.r*.7)return;
      if(t.id&&g.gone(t))return;
      const high=({rock:1.06,ore:1.96,tent:3.32,hull:2.11})[t.kind]||7;
      if(y<land(t.x,t.z)+high)blocked=true;
    },g.s.port?.supply);
    if(blocked)return false;
  }
  return true;
}

// Screen-facing vegetation is softened only where it crosses a sight line.
// Keep its world position, shadow, trunk collisions and resource state.
export function covers(p,eye,to,targetY) {
  const dx=to.x-eye.x,dz=to.z-eye.z;
  const ratio=((p.x-eye.x)*dx+(p.z-eye.z)*dz)/Math.max(.01,dx*dx+dz*dz);
  if(ratio<-.15||ratio>.974)return false;
  const r=p.s||1;
  const dist=Math.hypot(eye.x+ratio*dx-p.x,eye.z+ratio*dz-p.z);
  if(dist>r*2.83)return false;
  const altitude=(eye.y+(targetY-eye.y)*ratio-land(p.x,p.z))/r;
  const pine=p.kind==='pine'||p.kind==='wood';
  if(altitude>6.8)return false;
  return dist<(altitude<(pine?1.24:1.84)?.61:pine?2.05:2.83)*r;
}
export function obscures(g,eye,p){
  const h=g.hero;
  if(covers(p,eye,h,height(h.x,h.z,g.s.built.bridge)+1.52))return true;
  const subject=g.tempting||(g.selected?.state?g.selected:null);
  if(!subject||distance(h,subject)>17)return false;
  return covers(p,eye,subject,land(subject.x,subject.z)+1.25)||
    covers(p,eye,subject,land(subject.x,subject.z)+.43);
}

export function vantage(g,w){
  const h=g.hero,angle=Math.atan2(h.x-w.x,h.z-w.z);
  for(let i=1;i<=12;i++){
    const a=angle+Math.ceil(i/2)*Math.PI/6*(i%2?1:-1);
    const view={x:w.x+Math.sin(a)*6.92,z:w.z+Math.cos(a)*6.92};
    if(!inside(view.x,view.z))continue;
    let open=true;
    nearby(view.x,view.z,o=>{if(distance(o,view)<o.r+.72)open=false;},g.s.port?.supply);
    if(open&&clearSight(g,w,-a,view))return view;
  }
}
