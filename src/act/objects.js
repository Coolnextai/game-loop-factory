// A state is an absolute pose, not an instruction to build a particular puzzle.
// The renderer and the interaction tests use the very same pose as Rapier.
import { nearestOn } from './mechs.js';

export const objectSignals = {
  interact:'按 F 操作物体 id tag state', struck:'近战打中物体 id tag state heavy',
  changed:'物体完成变化 id tag from state',
  contact:'物体刚接触另一物体或主角 id tag state other otherTag otherState，主角 other 为 hero',
  separate:'两者刚分开，字段同 contact',
};
const name=x=>typeof x==='string' && x.trim() && !Object.hasOwn(Object.prototype,x);
const dict=x=>x && typeof x==='object' && !Array.isArray(x);
const vector=x=>Array.isArray(x) && x.length===3 && x.every(n=>Number.isFinite(n) && Math.abs(n)<=1024);
const fields=['at','size','yaw','solid','visible','color','use','hit'];
export function objectContext(levels){
  return Object.entries(levels).map(([level,s])=>{
    const objects=s.pieces?.filter(p=>p.kind==='object');
    if(!objects?.length)return '';
    return '可改变的物体和关联回应 '+JSON.stringify({level,objects,responses:s.responses})+'\n'+
      '局部修改用 {"op":"object","level":"地图编号","id":"物体编号","state":"已有状态名","set":{}}，set 内只写要变的属性 '+fields.join('、')+'。省略 state 改该物体的公共属性，状态内同名属性优先。位置 at 是绝对底面中心。也能单改某条变化用 {"op":"transition","level":"地图编号","rule":回应下标,"effect":效果下标,"set":{"duration":过渡秒数}}，下标从 0 开始，set 可改 duration、state 或 change。\n';
  }).join('');
}
export function editObject(spec,c){
  if(!dict(c.set)||!Object.keys(c.set).length)throw Error('缺少要修改的属性 set');
  if(c.op==='transition'){
    const effect=spec.responses?.[c.rule]?.effects?.[c.effect];
    if(!Number.isInteger(c.rule)||!Number.isInteger(c.effect)||!effect?.change || Object.keys(c.set).some(k=>!['duration','state','change'].includes(k)))throw Error('请指定已有的物体变化和要改的属性');
    Object.assign(effect,structuredClone(c.set));
    return '第 '+(c.rule+1)+' 条回应的物体变化改为 '+JSON.stringify(effect);
  }
  const p=spec.pieces.find(p=>p.kind==='object' && p.id===c.id);
  if(!p || (c.state!=null&&!Object.hasOwn(p.states,c.state)) || Object.keys(c.set).some(k=>!fields.includes(k)))throw Error('请指定已有的物体、状态和可改的属性');
  Object.assign(c.state!=null?p.states[c.state]:p,structuredClone(c.set));
  poses(p);
  return (p.name||p.id)+(c.state!=null?' · '+c.state:'')+' 更新了 '+Object.keys(c.set).join('、');
}

const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const half=size=>size.map(n=>n/2);
const mix=(a,b,t)=>a+(b-a)*t;

function poses(p) {
  const err=s=>{throw Error('object '+p.id+' '+s);};
  if(!name(p.id) || ['hero','$self','$other'].includes(p.id)) err('需要独立 id');
  if(p.tag!=null && !name(p.tag))err('tag 写一个性质名称');
  if(!dict(p.states) || !name(p.initial) || !Object.hasOwn(p.states,p.initial))err('initial 必须是 states 中的状态名');
  const unknown=Object.keys(p).filter(k=>![...fields,'kind','id','tag','initial','states','name','ground','phase'].includes(k));
  if(unknown.length)err('不支持 '+unknown.join('、'));
  const states=new Map();
  for(const [key,patch] of Object.entries(p.states)){
    if(!name(key)||!dict(patch)||Object.keys(patch).some(k=>!fields.includes(k)))err('状态 '+key+' 只能改 '+fields.join('、'));
    const {at,size,yaw=0,solid=true,visible=true,color='#6cb8b3',use=false,hit=false}={...p,...patch};
    if(!vector(at)||!vector(size)||size.some(v=>v<.01)||!Number.isFinite(yaw))err(key+' 需要 at、正数 size 三维数组和有效 yaw');
    if(![solid,visible,hit].every(v=>typeof v==='boolean') || !(use===false || name(use)))err(key+' solid、visible、hit 取布尔值，use 写操作文字或 false');
    if(typeof color!=='string'||!/^#[a-f0-9]{6}$/i.test(color))err(key+' color 写 #rrggbb');
    states.set(key,{at,size,yaw:yaw*Math.PI/180,solid,visible,color,use,hit});
  }
  return states;
}

const pair=on=>on==='contact'||on==='separate';
const accepts=(b,id,tag)=> (!id || b.id===id) && (!tag || b.tag===tag);
export function createObjects({level,phys,combat,hero,world}){
  if(level.objects.length>128)throw Error('每关最多 128 个 object');
  const byId=new Map(), bodies=[];
  const contacts=new Map();
  // Contact detection is opt-in. Test only the objects a rule observes.
  const watching=(Array.isArray(level.responses)?level.responses:[]).filter(r=>!r?.source && pair(r?.on));
  function pose(b,p){
    const c=b.collider;
    if(p.size!==b.size){
      const [x,y,z]=half(p.size);
      c.setHalfExtents({x,y,z});
    }
    if(p.yaw!==b.yaw)c.setRotation({x:0,y:Math.sin(p.yaw/2),z:0,w:Math.cos(p.yaw/2)});
    if(p.solid!==undefined && p.solid!==b.solid)c.setSensor(!p.solid);
    if(p.at!==b.at || p.size!==b.size)phys.placeBox(c,p.at,half(p.size));
    Object.assign(b,p);
  }
  function reset(){
    contacts.clear();
    for(const b of bodies){
      b.state=b.initial;b.motion=null;b.delta=[0,0,0];
      pose(b,b.states.get(b.initial));
    }
  }
  for(const p of level.objects){
    const states=poses(p);
    if(byId.has(p.id))throw Error('重复 object '+p.id);
    const b={id:p.id,tag:p.tag||'object',initial:p.initial,states,type:'object'};
    const home=states.get(p.initial);
    b.collider=phys.addBox({id:p.id,tag:b.tag,mover:b},home.at,half(home.size),home.yaw);
    bodies.push(b);byId.set(b.id,b);
  }
  reset();
  const signal=(type,b,data)=>world.emit(type,{id:b.id,tag:b.tag,state:b.state,...data});
  const near=(b,p)=>{
    const q=nearestOn(b.at,half(b.size),b.yaw,p);
    q[1]=Math.min(b.at[1]+b.size[1],Math.max(b.at[1],p[1]));
    return q;
  };
  function focus(){
    const p=[...hero.feet];p[1]+=.9;
    let target=null,d=Infinity;
    for(const b of bodies)if(b.use && !b.motion){
      const q=near(b,p),len=distance(p,q);
      if(len>1.8 || len>=d)continue;
      const wall=len>.01 && phys.ray(p,q.map((v,i)=>(v-p[i])/len),len,hero.collider);
      if(wall && wall.id!==b.id && wall.dist<len-.02)continue;
      target=b;d=len;
    }
    return {target,d};
  }
  if(combat){
    const previous=combat.strikables;
    combat.strikables=()=>[...(previous?.()||[]),...bodies.filter(b=>b.hit && !b.motion).map(b=>({
      id:b.id,point:p=>near(b,p),hit:({heavy})=>signal('struck',b,{heavy:!!heavy}),
    }))];
  }

  function candidates(r,other=false){
    const m=r.match||{};
    if(r.source || !Object.hasOwn(objectSignals,r.on) || (other && !pair(r.on)))return [];
    return bodies.filter(b=>other?accepts(b,m.other,m.otherTag):accepts(b,m.id,m.tag));
  }
  function checkRule(r,where){
    if(r.source||!Object.hasOwn(objectSignals,r.on))return;
    const check=(other,state)=>{
      const bs=candidates(r,other);
      if(!bs.length || (state!=null && !bs.some(b=>b.states.has(state))))throw Error(where+' 没有匹配的物体或状态 '+JSON.stringify(r.match));
      const key={interact:'use',struck:'hit'}[r.on];
      if(key && !bs.some(b=>[...b.states].some(([k,p])=>(state==null||k===state) && p[key])))throw Error(where+' 对应物体需设置 '+key);
    };
    check(false,r.match?.state);
    if(pair(r.on) && r.match?.other!=='hero' && (r.match?.other||r.match?.otherTag||r.match?.otherState))check(true,r.match?.otherState);
  }
  function checkChange(e,r){
    const {change:target,state,duration=0}=e;
    if(!name(state) || !Number.isFinite(duration) || duration<0 || Object.keys(e).some(k=>!['change','state','duration'].includes(k)))return 'change 需要 state 和可选的非负 duration 秒数';
    let bs;
    if(dict(target)){
      if(!name(target.tag)||Object.keys(target).some(k=>!['tag','near','radius'].includes(k))||
        (target.near!=null||target.radius!=null)&&(!byId.has(target.near)||!Number.isFinite(target.radius)||target.radius<=0))return '按性质改变用 {tag}，限制范围同时写 near:物体id 和 radius:距离';
      bs=bodies.filter(b=>b.tag===target.tag);
    }else if(target==='$self'||target==='$other'){
      if(target==='$other' && r.match?.other==='hero')return '不能改变主角的物体状态';
      bs=candidates(r,target==='$other');
    }else bs=bodies.filter(b=>b.id===target);
    if(!bs.length || bs.some(b=>!b.states.has(state)))return '找不到对象或状态 '+JSON.stringify(target)+' → '+state;
  }
  function change(e,event){
    const {change:t,state,duration=0}=e;
    const id=t==='$self'?event.id:t==='$other'?event.other:t;
    const targets=dict(t)?bodies.filter(b=>b.tag===t.tag && (!t.near || distance(b.at,byId.get(t.near).at)<=t.radius)):[byId.get(id)];
    for(const b of targets){
      if(!b || (b.motion?.state??b.state)===state)continue;
      b.motion={state,duration,time:0,at:b.at,size:b.size,yaw:b.yaw};
      if(!duration)advance(b,0);
    }
  }
  function advance(b,dt){
    const m=b.motion,p=b.states.get(m.state);
    const t=m.duration?Math.min(1,(m.time+=dt)/m.duration):1;
    const tween=(a,z)=>a.map((v,i)=>mix(v,z[i],t));
    const old=b.at,h=b.size[1];
    pose(b,t===1?p:{at:tween(m.at,p.at),size:tween(m.size,p.size),yaw:mix(m.yaw,p.yaw,t)});
    b.delta=b.at.map((v,i)=>v-old[i]+(i===1?b.size[1]-h:0));
    if(t===1){
      const from=b.state;
      b.state=m.state;b.motion=null;
      signal('changed',b,{from});
    }
  }
  function checkContacts(){
    for(const b of bodies){
      if(!watching.some(r=>accepts(b,r.match?.id,r.match?.tag)))continue;
      let touching=contacts.get(b);
      if(!touching)contacts.set(b,touching=new Set());
      for(const other of [hero,...bodies]){
        if(other===b)continue;
        const player=other===hero;
        const hit=!!b.collider.contactCollider(other.collider,player?hero.T.skin*2:.001);
        if(hit===touching.has(other))continue;
        if(hit)touching.add(other);else touching.delete(other);
        signal(hit?'contact':'separate',b,player?{other:'hero'}:{other:other.id,otherTag:other.tag,otherState:other.state});
      }
    }
  }
  return {
    events:[],byId,checkRule,checkChange,change,reset,
    reach:()=>focus().d,act:()=>focus().target?.use,
    spot(){const b=focus().target;return b?{at:b.at,h:b.size[1]}:null;},
    step(dt,intent){
      if(intent.talkPressed){const {target}=focus();if(target)signal('interact',target);}
      for(const b of bodies){
        if(b.motion)advance(b,dt);
        else b.delta=[0,0,0];
      }
      if(watching.length)checkContacts();
    },
    shapes:()=>bodies.filter(b=>b.visible),
    readout:()=>bodies.map(({id,state,motion,at})=>({id,state,at:[...at],to:motion?.state})),
  };
}
