import * as T from 'three';
import { landscape } from './landscape.js';
import { harborView } from './port/village.js';
import { props } from './props.js';
import { creature, ranger, solid } from './figures.js';
import { shape, group } from '../walk/models.js';
import { clamp, distance, yawTo } from './catalog.js';
import { land, height, nearby, inside } from './island.js';
import { berths } from './port/book.js';

const {sin,cos,PI,max,min}=Math;
const groundY=(x,z,b)=>max(-.21,height(x,z,b));
const phase=(a,b)=>Math.atan2(sin(a-b),cos(a-b));
const shade=()=>{
  const c=document.createElement('canvas');
  c.width=c.height=64;
  const ctx=c.getContext('2d'),f=ctx.createRadialGradient(32,32,2,32,32,31);
  f.addColorStop(0,'rgba(16,20,25,.45)');f.addColorStop(.45,'rgba(16,20,25,.31)');f.addColorStop(1,'rgba(10,17,21,0)');
  ctx.fillStyle=f;ctx.fillRect(0,0,64,64);
  return new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
};
const plane = new T.PlaneGeometry(1,1).rotateX(-PI/2);
const ring = new T.RingGeometry(.88,1,36).rotateX(-PI/2);
const shard = new T.OctahedronGeometry(1);
const arc=new T.RingGeometry(.879,1,33,1,.3,PI*.86).rotateX(-PI/2);
const tint=new Map();
function luminous(root,geo,color){
  if(!tint.has(color))tint.set(color,new T.MeshBasicMaterial({color,side:T.DoubleSide}));
  const mesh=new T.Mesh(geo,tint.get(color));root.add(mesh);
  return mesh;
}

function actors(world){
  const material=shade(),models=new Map();
  const bait=solid(world,'bait-on-ground',g=>{
    shape(g,'rock',0xfab852,0,.091,0,.301,.09,.301);
    for(const j of [-1,1])shape(g,'rock',0xff4420,j*.126,.186,0,.128,.131,.131);
    shape(g,'gem',0xffea83,0,.614,0,.081,.156,.079);
  });
  const guardRing=luminous(world,ring,0xffdc62);
  const beacon=luminous(world,ring,0x68ffcc);
  const pin=luminous(world,ring,0xffea79);
  return (g,t)=>{
    const bridge=g.s.built.bridge;
    const present=new Set();
    const update=(obj,id,name)=>{
      present.add(id);
      if(!models.has(id)){
        const holder=group(world);
        const art=id==='hero'?ranger(holder):creature(holder,name);
        const shadow=new T.Mesh(plane,material);
        holder.add(shadow);
        const warn=luminous(holder,ring,0xff5629);
        models.set(id,{holder,art,shadow,warn});
      }
      const {holder,art,shadow,warn}=models.get(id);
      const {x,z}=obj,y=groundY(x,z,bridge);
      holder.position.set(x,y,z);
      art.root.position.y=obj.air||0;
      art.animate(id==='hero'&&g.tempting?{...obj,peaceful:true}:obj,t);
      const dx=groundY(x+.38,z,bridge)-groundY(x-.38,z,bridge);
      const dz=groundY(x,z+.38,bridge)-groundY(x,z-.38,bridge);
      shadow.rotation.set(-Math.atan2(dz,.76),0,Math.atan2(dx,.76));
      shadow.position.y=.058;
      shadow.scale.setScalar((id==='hero'?1.39:1.67)-.33*(obj.air||0));
      warn.visible=!!obj.windup;
      if(warn.visible){warn.position.y=.127;warn.scale.setScalar(1.36+obj.windup);}
    };
    update(g.hero,'hero');
    guardRing.visible=!!(g.s.port&&g.s.night);
    if(guardRing.visible){
      const {x,z}=g.hero;
      guardRing.position.set(x,groundY(x,z,bridge)+.115,z);
      guardRing.scale.setScalar(.776+.043*sin(t*5));
    }
    for(const p of [...g.s.pets,...g.s.wild])update(p,p.id,p.id);
    for(const f of g.foes)if(g.s.night||distance(f,g.hero)<40)update(f,f.id,'foe');
    for(const [id,m] of models)if(!present.has(id)){world.remove(m.holder);models.delete(id);}
    const p=g.tempting?.bait;
    bait.visible=beacon.visible=!!p;
    if(p){
      bait.position.set(p.x,groundY(p.x,p.z,bridge),p.z);
      beacon.position.copy(bait.position);beacon.position.y+=.054;
      beacon.scale.setScalar(.42+.052*sin(t*7));
    }
    const goal=g.destination||g.selected;
    pin.visible=!!goal;
    if(goal){
      pin.position.set(goal.x,groundY(goal.x,goal.z,bridge)+.119,goal.z);
      pin.scale.setScalar(.821+sin(t*4)*.071);
    }
  };
}
function sparks(world) {
  const list=[];
  const colors={stone:0xff6837,love:0xff637a,level:0xffde44,note:0x83ffcb,spawn:0xba58ff,bolt:0xffdb31,
    chip:0xffde75,hit:0xffae37,hurt:0xff5326,burst:0xc1a6ff,call:0x98f3ff,gear:0x70ffd6,slam:0xf44436};
  function add(e,g){
    const c=colors[e.name]||0xffed93;
    const y=groundY(e.x,e.z,g.s.built.bridge);
    if(['call','slam','swing','bolt','stone'].includes(e.name)){
      const slash=e.name==='swing';
      const mesh=luminous(world,slash?arc:e.to?shard:ring,c);
      mesh.position.set(e.x,y+(e.to?1.22:slash?.931:.179),e.z);
      mesh.rotation.set(slash?.297:0,-g.hero.yaw,0);
      list.push({e,mesh,age:0,ttl:slash?.222:e.name==='stone'?.78:e.to?.187:.464,y});return;
    }
    const count=e.name==='level'?38:e.name==='burst'?17:9;
    for(let i=0;i<count;i++){
      const mesh=luminous(world,shard,i%3?c:0xfff7cb);
      mesh.position.set(e.x,y+.878,e.z);
      const a=i*2.3999;
      list.push({e,mesh,age:0,ttl:(i%4*.101+.37)*(count>20?1.97:1),y:y+.878,
        v:[sin(a)*(1+cos(i)*.517),1.685+.674*(i%4),cos(a)*1.584]});
    }
  }
  return (g,events,dt)=>{
    for(const e of events)add(e,g);
    for(let i=list.length-1;i>=0;i--){
      const s=list[i],{mesh,e,y}=s;
      s.age+=dt;
      const t=s.age/s.ttl;
      if(t>=1){list.splice(i,1);world.remove(mesh);continue;}
      if(s.v){
        const [x,v,z]=s.v;
        mesh.position.set(e.x+x*s.age,y+(v-2.14*s.age)*s.age,e.z+z*s.age);
        const size=.085*(1-t);mesh.scale.set(size,size*1.86,size);
        mesh.rotation.z=t*5;
      }else if(e.to){
        mesh.position.set(e.x+(e.to.x-e.x)*t,y+1+sin(t*PI)*(e.name==='stone'?4:1)+(land(e.to.x,e.to.z)-y)*t,e.z+(e.to.z-e.z)*t);
        mesh.scale.setScalar(e.name==='stone'?.51:.186);
      }else {
        mesh.scale.setScalar(.6+2*t);
        if(e.name==='swing')mesh.rotation.y=-g.hero.yaw+(t-.5)*1.75;
      }
    }
  };
}
function portrait(renderer){
  const showroom=new T.Scene();
  const sky=new T.HemisphereLight(0xfff8ee,0xffbf9a,2.14);
  const rim=new T.DirectionalLight(0xaaffff,1.13);rim.position.set(-3,5,-6);
  const light=new T.DirectionalLight(0xffefcd,2.38);light.position.set(-4,6,4);
  showroom.add(light,sky,rim);
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,50),models=new Map();
  return (g,canvas,t,angle)=>{
    const id=canvas.dataset.actor;
    if(!models.has(id))models.set(id,id==='hero'?ranger(showroom):creature(showroom,id));
    for(const [key,p] of models)p.root.visible=key===id;
    const model=models.get(id),person=id==='hero';
    const dest=person?g.hero:[...g.s.pets,...g.s.wild].find(p=>p.id===id);
    const slots={...g.hero.slots};
    if(canvas.dataset.slot)slots[canvas.dataset.slot]=canvas.dataset.wear||null;
    model.animate({...dest,slots,speed:0,hike:0,roll:0,flash:0,down:0,crouch:false,air:0,cooldown:0,eating:0,busy:0,joy:0,yaw:PI+angle},t);
    const rect=canvas.getBoundingClientRect();
    const dpr=renderer.getPixelRatio(),width=Math.min(rect.width,innerWidth),height=Math.min(rect.height,innerHeight);
    if(width<1||height<1)return;
    const w=Math.floor(width*dpr),h=Math.floor(height*dpr);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const ratio=w/h;
    const half=person?max(1.18,.849/ratio):id==='hart'?max(1.382,1.008/ratio):max(.908,1.057/ratio);
    const cy=person?.948:id==='hart'?1.157:.658;
    Object.assign(camera,{left:-half*ratio,right:half*ratio,top:half,bottom:-half});
    camera.position.set(0,2.78,8);
    camera.lookAt(0,cy,0);
    camera.updateProjectionMatrix();
    renderer.setViewport(0,0,width,height);
    renderer.setScissor(0,0,width,height);renderer.setScissorTest(true);
    renderer.render(showroom,camera);
    const ctx=canvas.getContext('2d');ctx.clearRect(0,0,w,h);
    ctx.drawImage(renderer.domElement,0,renderer.domElement.height-h,w,h,0,0,w,h);
    renderer.setScissorTest(false);
    renderer.setViewport(0,0,innerWidth,innerHeight);
  };
}

export function createView(canvas){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
  renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.enabled=true;
  const world=new T.Scene(),camera=new T.PerspectiveCamera(53,1,.075,275);
  const light=landscape(world), show=props(world), town=harborView(world), pose=actors(world), particles=sparks(world), drawPortrait=portrait(renderer);
  const proj=new T.Vector3();
  const state={yaw:0,pitch:.286,zoom:5.25,spin:.42,manual:0,quality:'high',resize,draw,project,where,reset,focus};
  let active, aim=new T.Vector3(), eye=new T.Vector3(), radius, look=null;
  let study=0, nearStudy=0, faceDistance=0, panorama=0, watch=null;
  function reset(g){
    active=g;
    state.yaw=g.s.time>0?g.hero.yaw:({mill:-.707,trail:-.552,watch:1.745,harbor:0})[g.id];
    if(!g.s.time)g.hero.yaw=state.yaw;
    state.pitch=g.s.port?.315:.27;state.zoom=g.s.port?6.45:5.26;state.manual=0;state.spin=.41;look=null;radius=null;
    study=nearStudy=faceDistance=0;
    watch=g.s.port&&g.s.night;panorama=watch?1:0;
    if(g.s.camera){
      const {yaw,pitch,zoom}=g.s.camera;
      if([yaw,pitch,zoom].every(Number.isFinite)){
        state.yaw=yaw;state.pitch=clamp(pitch,-.017,.99);state.zoom=clamp(zoom,3.15,9.41);
      }
    }
  }
  function resize(){
    renderer.shadowMap.enabled=state.quality!=='low';
    renderer.setPixelRatio(min(window.devicePixelRatio,state.quality==='low'?.87:state.quality==='mid'?1.04:1.58));
    renderer.setSize(innerWidth,innerHeight,false);
    camera.aspect=innerWidth/innerHeight;
    camera.fov=camera.aspect<.8?66:camera.aspect>2?57:52;
    camera.updateProjectionMatrix();
  }
  function focus(g,p,instant=false){
    if(!p){look=null;state.manual=0;return;}
    look=distance(g.hero,p)>.2?p:null;
    state.manual=0;
    if(instant&&look)state.yaw=yawTo(g.hero,p);
  }
  function follow(g,t,dt,home) {
    const h=g.hero,bridge=g.s.built.bridge;
    if(g.s.port&&['brief','end'].includes(g.menu?.type)){
      const narrow=camera.aspect<.81;
      const {z}=berths[g.s.port.supply];
      // Show the actual waiting or moored ship, with the village above it.
      const x=21.5;
      camera.position.set(x+13.6+sin(t*.21)*.57,narrow?10.4:8.22,z+9.3);
      if(narrow)camera.lookAt(x-.55,-1.21,z-.58);
      else camera.lookAt(x+2.94,3.76,z-4.72);
      radius=null;return;
    }
    if(g.menu?.type==='end'){
      // Keep the outcome in the same world. Leave room for the account
      // of this trip on the right, or below the scene on a phone.
      const id=g.menu.id,compact=innerWidth<660;
      const [x,z,y,dist]=id==='mill'?[-9,28,6.5,17.21]:id==='tree'?[-4.6,33,2.62,8.94]:[0,29,1.58,6.24];
      const h=land(x,z)+y;
      const theta=(id==='mill'?.46:id==='tree'?.76:1.12)+sin(t*.21)*.039;
      const reach=dist*(compact?1.72:1);
      const drift=dist*Math.min(.46,camera.aspect*.226);
      camera.position.set(x+sin(theta)*reach,h+reach*.09,z-cos(theta)*reach);
      if(compact)camera.lookAt(x,h-reach*.325,z);
      else camera.lookAt(x-drift*cos(theta),h,z-drift*sin(theta));
      radius=null;return;
    }
    if(home){
      const theta=.13*sin(t*.099),y=land(0,21);
      camera.position.set(2.32+theta,y+1.312,16.19);
      camera.lookAt(.421,y+.458,21.34);radius=null;return;
    }
    const ease=1-Math.exp(-dt*6);
    // Opening the defence widens the view along the two actual attack paths.
    // Keep the player's heading in the wild, and on resuming a saved night.
    const battle=g.s.port&&g.s.night;
    if(battle&&!watch&&distance(h,{x:0,z:29})<19){
      look=null;state.manual=0;state.yaw=0;state.pitch=.313;
    }
    watch=battle;
    panorama+=((battle?1:0)-panorama)*(1-Math.exp(-dt*3.7));
    state.manual=max(0,state.manual-dt);
    const wild=g.tempting||(!g.destination&&g.selected?.state&&distance(h,g.selected)<11.8?g.selected:null);
    if(!state.manual){
      const a=battle?null:g.destination||look||(g.tempting?wild:null);
      if(a&&distance(h,a)>.6){
        const sideOn=(a.kind||a.order)&&!g.s.night&&distance(h,a)<5;
        const offset=sideOn?clamp((5-distance(h,a))*.243,0,.844):0;
        const d=phase(yawTo(h,a)-offset,state.yaw);
        state.yaw+=d*ease;
        if(g.destination&&sideOn)look=a;
        if(Math.abs(d)<.016)look=null;
      }else look=null;
    }else look=null;
    // Frame the animal to one side while keeping the movement axis pointed
    // down the approach. Backing away still means pressing S.
    const observing=wild&&!state.manual&&!g.s.night;
    study+=((observing?1:0)-study)*ease;
    if(observing){
      faceDistance=distance(h,wild);
      nearStudy+=((1-clamp((faceDistance-3)/6,0,1))-nearStudy)*ease;
    }
    const portrait=camera.aspect<.75;
    const wide=clamp(1.07/camera.aspect,1,2.32);
    const zoom=state.zoom+(g.s.night&&!g.s.port?2.58:0)+panorama*12.7*wide+clamp((.93-camera.aspect)*3,0,1.43)+
      study*(portrait?2.25+faceDistance*.241:.16*faceDistance);
    const swing=study*(.543+.56*nearStudy)*(portrait?.71:1);
    const pitch=clamp(state.pitch+(g.s.night&&!g.s.port?.243:0)+panorama*.495+study*.073,-.04,1.064);
    const dx=sin(state.yaw-swing),dz=-cos(state.yaw-swing);
    const y=groundY(h.x,h.z,bridge)+1.114+h.air*.31+(observing?clamp((groundY(wild.x,wild.z,bridge)-groundY(h.x,h.z,bridge))*.28,-.4,.94)*study:0);
    const shift=(portrait?.53:clamp(camera.aspect-.71,.31,.67)*.613)*(1-study)*(1-panorama);
    const ahead=clamp(faceDistance*.374,.48,3.05)*study+panorama*(portrait?4.4:3.7);
    aim.set(h.x-shift*dz+sin(state.yaw)*ahead, radius===null?y:aim.y+(y-aim.y)*min(1,dt*14),h.z+shift*dx-cos(state.yaw)*ahead);
    // Both fork markers should stay in frame while fighting at the lamp.
    if(battle&&Math.abs(h.x)<7&&Math.cos(state.yaw)>.9&&h.z>21)
      aim.x-=h.x*(1-Math.abs(h.x)/7)*panorama*.82;
    const pos=(d)=>eye.set(aim.x-dx*cos(pitch)*d,aim.y+sin(pitch)*d,aim.z-dz*cos(pitch)*d);
    let limit=zoom;
    // Spring arm shortens in front of hills, trunks and solid buildings.
    for(let i=.96;i<zoom;i+=.23) {
      const v=pos(i);
      let clipped=land(v.x,v.z)+.28>v.y;
      nearby(v.x,v.z,p=>{
        const size=p.r+(p.kind==='rock'?.125:.31);
        const high=({rock:1.21,ore:2.2,hull:2.2,tent:3.43,post:1,forge:1.45,stall:3.15,oven:2.25,house:5.58})[p.kind]||11;
        if(panorama<.2&&distance(v,p)<size&&v.y<land(p.x,p.z)+high)clipped=true;
      },g.s.port?.supply);
      if(clipped){limit=max(1.51,i-.198);break;}
    }
    radius=radius===null||limit<radius?limit:radius+(limit-radius)*ease;
    camera.position.copy(pos(radius));
    camera.position.y=max(camera.position.y,land(eye.x,eye.z)+.42);
    camera.lookAt(aim);
  }
  function project(o,up=0){
    proj.set(o.x,groundY(o.x,o.z,!!active.s.built.bridge)+up,o.z).project(camera);
    return {x:(proj.x+1)*.5*innerWidth,y:(1-proj.y)*.5*innerHeight,visible:proj.z>0&&proj.z<1&&Math.abs(proj.x)<1&&Math.abs(proj.y)<1};
  }
  const ray=new T.Raycaster();
  function where(x,y){
    ray.setFromCamera({x:x/innerWidth*2-1,y:1-y/innerHeight*2},camera);
    for(let d=.41;d<100;d+=.285){
      const p=ray.ray.at(d,proj);
      if(p.y<=groundY(p.x,p.z,active.s.built.bridge))return inside(p.x,p.z)?{x:p.x,z:p.z}:null;
    }
  }
  function draw(g,t,dt,events=[],preview=null){
    if(active!==g)reset(g);
    const home=g.menu?.type==='home';
    if(preview)drawPortrait(g,preview,t,state.spin);
    follow(g,t,dt,home);
    g.viewYaw=state.yaw;
    light(g,camera,t,dt,home);show(g,t,camera);town(g,t,camera);pose(g,t);particles(g,events,dt);
    renderer.render(world,camera);
  }
  resize();return state;
}
