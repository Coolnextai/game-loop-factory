// A plane in Rapier 3D. Rendering, input and rule evaluation share the same
// units and clock. The browser and headless simulation both run this module.
import { safeTree } from './data-tree.js';

export const HZ=120;
const dt=1/HZ;
const object=x=>x && typeof x==='object' && !Array.isArray(x);
const num=(n,min=-10000,max=10000)=>Number.isFinite(n)&&n>=min&&n<=max;
const vec=(p,min)=>Array.isArray(p)&&p.length===2&&p.every(x=>num(x,min));
const id=x=>typeof x==='string'&&x.length>0&&x.length<=80&&!Object.hasOwn(Object.prototype,x);
const color=x=>typeof x==='string'&&/^#[a-f0-9]{6}$/i.test(x);
const own=(o,k)=>Object.hasOwn(o,k);
function check(ok,why){if(!ok)throw Error('physics '+why);}
function fields(o,keys,label){
  check(object(o),label+' 需要对象');
  const allowed=keys.split(' ');
  const unknown=Object.keys(o).filter(k=>!allowed.includes(k));
  check(!unknown.length,label+' 未知字段 '+unknown.join('、'));
}
const bodyFields='id tag type at r size angle mass velocity damping spin rotate angularDamping force bounce friction zone zoneTarget drift marked color stroke glow trail faceVelocity layer art label active unlock';
const ops='add set mark remove say result impulse force velocity torque place pulse flash sound'.split(' ');
const styles='art color stroke glow label';
const inputs=['down','up','move','tap','drag','key','hold','keyup'];
const contact=['enter','exit'];
const triggers=[...inputs,...contact,'start','step','idle'];
const aliases=['self','other','point','origin','*'];
const bodyTypes=['dynamic','fixed','sensor','decor'];

export function planeLevels(config){
  check(object(config)&&safeTree(config),'需要安全有限的配置');
  fields(config,'size gravity walls rest vars bodies rules levels hud best title tip background accent specks art','场景');
  const {size,levels=[{}],bodies=[],rules=[],art={},hud={}}=config;
  check(vec(size,1)&&size.every(v=>v<=500),'size 为 [宽,高]，1 到 500');
  check(Array.isArray(levels)&&levels.length>0&&levels.length<=64,'关卡数 1 到 64');
  check(Array.isArray(bodies)&&Array.isArray(rules)&&object(art)&&object(hud),'bodies/rules 为数组，art/hud 为对象');
  check(config.accent==null||color(config.accent),'accent 写 #rrggbb');
  check(config.specks==null||num(config.specks,0,500),'specks 限 0 到 500');
  for(const [name,parts] of Object.entries(art)){
    check(id(name)&&Array.isArray(parts)&&parts.length<=80,'art 图元数组无效 '+name);
    for(const p of parts){
      fields(p,'points at r fill stroke width alpha',name);
      check(p.points?Array.isArray(p.points)&&p.points.length>1&&p.points.length<=128&&p.points.every(q=>vec(q)):
        vec(p.at??[0,0])&&(num(p.r,.001)||vec(p.r,.001)),name+' 图元需要 points 或 r');
      check((p.fill==null||color(p.fill)||p.fill==='none')&&(p.stroke==null||color(p.stroke))&&num(p.width??.05,0)&&num(p.alpha??1,0,1),name+' 颜色或线宽无效');
    }
  }
  const base=new Map(bodies.map(b=>[b?.id,b]));
  check(base.size===bodies.length,'公共物体 id 重复');
  return levels.map((level,i)=>{
    fields(level,'title tip vars bodies rules gravity walls background','第 '+(i+1)+' 关');
    const items=new Map(base),seen=new Set();
    check(Array.isArray(level.bodies??[])&&Array.isArray(level.rules??[]),'关卡 bodies/rules 应为数组');
    for(const b of level.bodies??[]){
      check(id(b?.id)&&!seen.has(b.id),'关内 id 缺失或重复 '+b?.id);
      seen.add(b.id);
      if(b.omit===true){check(items.delete(b.id),'omit 找不到 '+b.id);continue;}
      const p={...items.get(b.id),...b};
      if(b.r!=null&&b.size==null)delete p.size;
      if(b.size!=null&&b.r==null)delete p.r;
      items.set(b.id,p);
    }
    const scene={...config,...level,art,hud,bodies:[...items.values()],vars:{...config.vars,...level.vars},rules:[...rules,...level.rules??[]]};
    validateScene(scene,i+1);
    return scene;
  });
}

function validateScene(s,n){
  const ok=(test,msg)=>check(test,'第 '+n+' 关 '+msg);
  ok(vec(s.gravity??[0,0])&&num(s.walls??0,0,1)&&num(s.rest??.035,0,10),'重力、边界或静止阈值无效');
  ok(s.background==null||Array.isArray(s.background)&&s.background.length===2&&s.background.every(color),'background 需要两种颜色');
  ok(s.bodies.length>0&&s.bodies.length<=256&&s.rules.length<=256,'最多 256 个物体和 256 条规则');
  ok(Object.entries(s.vars).every(([k,v])=>id(k)&&num(v)),'vars 需要数值');
  for(const key of [...Object.keys(s.hud),...(s.best?[s.best]:[])])ok(own(s.vars,key),'没有变量 '+key);
  const names=new Set(s.bodies.map(b=>b.id)),tags=new Set(s.bodies.map(b=>b.tag).filter(Boolean));
  const sel=k=>typeof k==='string'&&(names.has(k)||tags.has(k)||['self','other','*'].includes(k));
  const pos=k=>vec(k)||names.has(k)||['self','other','point','origin'].includes(k);
  const visual=(p,k)=>{
    ok((p.art==null||own(s.art,p.art))&&num(p.glow??0,0,100),'未知图形或 glow 无效 '+k);
    for(const x of ['color','stroke'])ok(p[x]==null||color(p[x]),k+' '+x+' 写 #rrggbb');
  };
  for(const b of s.bodies){
    fields(b,bodyFields,'body '+b.id);
    ok(id(b.id)&&!aliases.includes(b.id)&&(!b.tag||id(b.tag)&&!aliases.includes(b.tag))&&bodyTypes.includes(b.type),b.id+' 编号、tag 或 type 错误');
    ok(vec(b.at)&&((num(b.r,.005)&&!b.size)||(vec(b.size,.01)&&b.r==null)),b.id+' 需要 at 和半径 r 或 size');
    for(const k of ['angle','layer','spin'])ok(num(b[k]??0),b.id+' '+k+' 无效');
    for(const k of ['damping','angularDamping','friction','trail'])ok(num(b[k]??0,0,100),b.id+' '+k+' 无效');
    for(const k of ['velocity','force','zone'])ok(b[k]==null||vec(b[k]),b.id+' '+k+' 需要二维向量');
    ok(num(b.mass??1,.001)&&num(b.bounce??0,0,1)&&(!b.zoneTarget||sel(b.zoneTarget)),b.id+' 质量、弹性或目标无效');
    ok(!b.drift||(b.type!=='dynamic'&&vec(b.drift.by)&&num(b.drift.period,.05)),b.id+' drift 需要非动态体、by 和正 period');
    visual(b,b.id);
    if(b.active){fields(b.active,styles,b.id+' active');visual(b.active,b.id);}
  }
  const scalar=x=>num(x)||x==='time'||x==='stage'||(typeof x==='string'&&x.startsWith('$')&&own(s.vars,x.slice(1)))||
    (object(x)&&Object.keys(x).length===1&&['speed','count','markedCount'].some(k=>sel(x[k])));
  function condition(q){
    if(!object(q)||Object.keys(q).length!==1)return false;
    const [k,v]=Object.entries(q)[0];
    if(k==='and'||k==='or')return Array.isArray(v)&&v.every(condition);
    if(k==='not')return condition(v);
    if(k==='marked'||k==='allMarked')return sel(v);
    if(k==='touch')return Array.isArray(v)&&v.length===2&&v.every(sel);
    if(k==='quiet')return typeof v==='boolean';
    if(k==='inside')return Array.isArray(v)&&v.length===4&&v.every(x=>num(x));
    return ['gt','lt','eq','gte','lte'].includes(k)&&Array.isArray(v)&&v.length===2&&v.every(scalar);
  }
  for(const [i,rule] of s.rules.entries()){
    const label='rules['+i+']';
    fields(rule,'on a b key when once do',label);
    ok(triggers.includes(rule.on)&&(!rule.a||sel(rule.a))&&(!rule.b||sel(rule.b)),label+' 未知事件或对象 '+[rule.on,rule.a,rule.b].join(' '));
    ok(!rule.when||condition(rule.when),label+' 未知条件或引用 '+JSON.stringify(rule.when));
    ok(Array.isArray(rule.do)&&rule.do.length>0&&rule.do.length<=64,label+' 需要 do 动作数组');
    for(const e of rule.do){
      fields(e,ops.join(' ')+' value vector scale amount at from radius strength speed falloff color text delay',label);
      const actions=ops.filter(k=>own(e,k)),k=actions[0],v=e[k];
      ok(actions.length===1&&num(e.delay??0,0,600),label+' 每项只写一个动作，delay 单位秒');
      if(['add','set'].includes(k))ok(Array.isArray(v)&&v.length===2&&own(s.vars,v[0])&&scalar(v[1]),label+' 变量或数值无效 '+v);
      else if(k==='result')ok(['won','lost'].includes(v),label+' 结局无效');
      else if(k==='sound')ok(['tap','hit','chime'].includes(v),label+' 音效无效');
      else if(k==='say')ok(typeof v==='string',label+' say 要用文字');
      else if(k==='flash')ok(pos(v)&&num(e.radius??1,.001),label+' flash 需要位置');
      else{
        ok(sel(v),label+' 未知目标 '+v);
        if(['impulse','force','velocity'].includes(k))ok((vec(e.vector)||['drag','aim'].includes(e.vector))&&num(e.scale??1),label+' 缺少向量');
        if(k==='place')ok(pos(e.at),label+' place 缺少 at');
        if(k==='torque')ok(num(e.amount),label+' torque 缺少 amount');
        if(k==='pulse')ok(pos(e.from)&&num(e.radius,.001)&&num(e.strength)&&num(e.speed??1,.001)&&num(e.falloff??0,0,1),label+' pulse 的 from、radius、strength、speed 或 falloff 无效');
      }
      ok(!e.color||color(e.color),label+' color 写 #rrggbb');
    }
  }
}

const point=v=>[v.x,v.y];
const vector=([x,y],k=1)=>({x:x*k,y:y*k,z:0});
const speed=b=>Math.hypot(...point(b.rb.linvel()));
const angle=z=>({x:0,y:0,z:Math.sin(z/2),w:Math.cos(z/2)});
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const distance=(a,b)=>Math.hypot(...sub(a,b));
const pair=(a,b)=>a.index<b.index?a.index+':'+b.index:b.index+':'+a.index;

export function createDynamics(R,source,stage=0){
  const scenes=planeLevels(source);
  check(Number.isInteger(stage)&&scenes[stage],'关卡编号无效');
  const spec=scenes[stage], {size,gravity=[0,0],rest=.035}=spec;
  const world=new R.World(vector(gravity)),queue=new R.EventQueue(true);
  world.timestep=dt;
  const bodies=[],byId=new Map(),handles=new Map(),pairs=new Set();
  const vars={...spec.vars},held=new Set(),fired=new Set(),events=[],pulses=[],delayed=[];
  let tick=0,credit=0,outcome=null,message='',lastInput=null,disposed=false;

  function add(p,wall=false){
    const dynamic=p.type==='dynamic';
    const desc=dynamic?R.RigidBodyDesc.dynamic():p.drift?R.RigidBodyDesc.kinematicPositionBased():R.RigidBodyDesc.fixed();
    desc.setTranslation(...p.at,0).setRotation(angle((p.angle||0)*Math.PI/180));
    if(dynamic)desc.enabledTranslations(true,true,false).enabledRotations(false,false,!!p.rotate)
      .setCcdEnabled(true).setLinearDamping(p.damping??0).setAngularDamping(p.angularDamping??0)
      .setLinvel(...p.velocity??[0,0],0).setAngvel({x:0,y:0,z:(p.spin||0)*Math.PI/180});
    const rb=world.createRigidBody(desc);
    const b={spec:p,id:p.id,tag:p.tag,index:bodies.length,rb,dynamic,wall,marked:!!p.marked,removed:false,
      get at(){return point(rb.translation());},get velocity(){return point(rb.linvel());},get speed(){return speed(b);}};
    if(p.type!=='decor'){
      const shape=p.r?R.ColliderDesc.ball(p.r):R.ColliderDesc.cuboid(p.size[0]/2,p.size[1]/2,1);
      shape.setSensor(p.type==='sensor').setFriction(p.friction??0).setRestitution(p.bounce??0)
        .setRestitutionCombineRule(R.CoefficientCombineRule.Max).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS);
      if(dynamic)shape.setMass(p.mass??1);
      b.collider=world.createCollider(shape,rb);
      handles.set(b.collider.handle,b);
    }
    bodies.push(b);byId.set(p.id,b);
  }
  function dispose(){if(!disposed){disposed=true;queue.free();world.free();}}
  try{
    for(const p of spec.bodies)add(p);
    if(spec.walls!=null){
      const [w,h]=size;
      for(const [x,y,u,v] of [[-.5,h/2,1,h+2],[w+.5,h/2,1,h+2],[w/2,-.5,w,1],[w/2,h+.5,w,1]])
        add({type:'fixed',id:'@edge'+bodies.length,at:[x,y],size:[u,v],bounce:spec.walls},true);
    }
  }catch(e){dispose();throw e;}
  const dynamic=bodies.filter(b=>b.dynamic);
  const zones=bodies.filter(b=>b.spec.zone);
  const match=(b,key)=>!key||key==='*'||b.id===key||b.tag===key;
  function targets(k,ctx){
    if(k==='self'||k==='other')return ctx[k]&&!ctx[k].removed?[ctx[k]]:[];
    return bodies.filter(b=>!b.wall&&!b.removed&&match(b,k));
  }
  function at(v,c){
    if(Array.isArray(v))return v;
    if(v==='point'||v==='origin')return c[v];
    return targets(v,c)[0]?.at;
  }
  function value(v,c){
    if(typeof v==='number')return v;
    if(v==='time')return tick*dt;
    if(v==='stage')return stage+1;
    if(typeof v==='string')return vars[v.slice(1)];
    if(v.speed)return targets(v.speed,c)[0]?.speed??0;
    const group=targets(v.count??v.markedCount,c);
    return v.count?group.length:group.filter(b=>b.marked).length;
  }
  const quiet=()=>!delayed.length&&!pulses.length&&dynamic.every(b=>b.removed||
    (b.speed<=rest&&Math.abs(b.rb.angvel().z)<=rest&&!b.accelerating));
  function passes(q,c){
    if(!q)return true;
    if(q.and)return q.and.every(v=>passes(v,c));
    if(q.or)return q.or.some(v=>passes(v,c));
    if(q.not)return !passes(q.not,c);
    if(q.marked)return !!targets(q.marked,c)[0]?.marked;
    if(q.allMarked)return targets(q.allMarked,c).every(b=>b.marked);
    if(q.touch)return targets(q.touch[0],c).some(a=>targets(q.touch[1],c).some(b=>pairs.has(pair(a,b))));
    if(own(q,'quiet'))return quiet()===q.quiet;
    if(q.inside){
      const [x,y,w,h]=q.inside;
      return !!c.point&&c.point[0]>=x&&c.point[0]<=x+w&&c.point[1]>=y&&c.point[1]<=y+h;
    }
    const [k,v]=Object.entries(q)[0],a=value(v[0],c),b=value(v[1],c);
    return {eq:a===b,gt:a>b,lt:a<b,gte:a>=b,lte:a<=b}[k];
  }
  function emit(type,data){
    if(events.length<512)events.push({type,...data,time:tick*dt});
  }
  function sweep(p){
    const before=p.r;
    p.r=Math.min(p.radius,p.r+(p.speed?p.speed*dt:p.radius));
    for(const b of p.targets){
      if(!b.dynamic||b.removed||p.hit.has(b))continue;
      const d=distance(b.at,p.at),extent=b.spec.r??Math.min(...b.spec.size)/2;
      // Test the swept front against both positions so fast crossing bodies
      // cannot skip a thin front or be struck on every overlapping frame.
      const prior=p.previous.get(b)??d;
      p.previous.set(b,d);
      if(Math.min(d,prior)>p.r+extent||Math.max(d,prior)<before-extent)continue;
      p.hit.add(b);
      if(d<1e-6)continue;
      const amount=p.strength*(1-(p.falloff||0)*Math.min(1,d/p.radius));
      const impulse=vector(sub(b.at,p.at),amount/d);
      b.rb.applyImpulse(impulse,true);
      emit('impulse',{id:b.id,at:p.at,vector:point(impulse)});
    }
    return p.r<p.radius;
  }
  function execute(e,c){
    if(e.add||e.set){
      const [k,v]=e.add||e.set;
      vars[k]=Math.max(-1e9,Math.min(1e9,(e.add?vars[k]:0)+value(v,c)));return;
    }
    if(e.result){outcome={result:e.result,text:e.text||'',time:tick*dt};emit('result',outcome);return;}
    if(e.say){message=e.say;emit('say',{text:e.say});return;}
    if(e.sound){emit('sound',{sound:e.sound});return;}
    if(e.flash){const p=at(e.flash,c);if(p)emit('flash',{at:p,color:e.color,radius:e.radius??1});return;}
    if(e.pulse){
      const p=at(e.from,c);
      if(!p||pulses.length>=96)return;
      const pulse={...e,at:p,r:0,targets:targets(e.pulse,c),hit:new Set(),previous:new Map()};
      emit('pulse',{at:p,color:e.color,radius:e.radius,speed:e.speed});
      if(e.speed)pulses.push(pulse);else sweep(pulse);
      return;
    }
    const op=ops.find(k=>own(e,k));
    for(const b of targets(e[op],c)){
      if(op==='mark'){b.marked=e.value??true;continue;}
      if(op==='remove'){b.removed=true;b.rb.setEnabled(false);continue;}
      if(op==='place'){
        const p=at(e.at,c);if(p)b.rb.setTranslation(vector(p),true);
        continue;
      }
      if(!b.dynamic)continue;
      if(op==='torque'){b.rb.applyTorqueImpulse({x:0,y:0,z:e.amount},true);continue;}
      const v=e.vector==='drag'?c.drag:e.vector==='aim'&&c.point?sub(c.point,b.at):e.vector;
      if(!vec(v))continue;
      const impulse=vector(v,(e.scale??1)*(op==='force'?dt:1));
      if(op==='velocity')b.rb.setLinvel(impulse,true);
      else b.rb.applyImpulse(impulse,true);
    }
  }
  const grouped=new Map(triggers.map(on=>[on,spec.rules.filter(r=>r.on===on)]));
  function fire(on,ctx={}){
    for(const rule of grouped.get(on)||[]){
      if(outcome||fired.has(rule)||(rule.key&&rule.key!==ctx.key))continue;
      let c=ctx;
      if(contact.includes(on)){
        if(!match(ctx.self,rule.a)||!match(ctx.other,rule.b)){
          if(!match(ctx.other,rule.a)||!match(ctx.self,rule.b))continue;
          c={...ctx,self:ctx.other,other:ctx.self};
        }
      }else if(rule.a&&ctx.hits){
        // An overlapping zone should not swallow an input bound to a
        // different shape. A group binding still fires once per gesture.
        const self=ctx.hits.find(b=>!b.removed&&match(b,rule.a));
        if(!self)continue;
        c={...ctx,self};
      }else if(rule.a&&(!ctx.self||!match(ctx.self,rule.a)))continue;
      if(!passes(rule.when,c))continue;
      if(rule.once)fired.add(rule);
      for(const e of rule.do){
        if(e.delay){
          check(delayed.length<512,'待执行动作过多');
          delayed.push({due:tick+Math.round(e.delay*HZ),e,c});
        }else execute(e,c);
        if(outcome)break;
      }
    }
  }
  function input(event){
    if(outcome||!event)return;
    if(event.on==='cancel'){held.clear();return;}
    if(!inputs.includes(event.on)||event.on==='hold')return;
    const {on,key}=event;
    if(on==='key'||on==='keyup'){
      if(typeof key!=='string'||key.length>64)return;
      if(on==='key'){if(held.has(key))return;held.add(key);}else held.delete(key);
      fire(on,{key});return;
    }
    const {point:p,origin=p}=event;
    if(!vec(p)||!vec(origin)||p.some((v,i)=>v<0||v>size[i]))return;
    const pos=on==='drag'?origin:p;
    const location=vector(pos);
    const hits=bodies.filter(b=>!b.removed&&!b.wall&&b.collider?.containsPoint(location))
      .sort((a,b)=>(b.spec.layer??(b.dynamic?1:0))-(a.spec.layer??(a.dynamic?1:0))||b.index-a.index);
    lastInput={on,point:[...p],origin:[...origin]};
    fire(on,{...lastInput,drag:sub(p,origin),hits,self:hits[0]});
  }
  function step(){
    tick++;
    for(let i=0;i<delayed.length&&!outcome;){
      if(delayed[i].due>tick){i++;continue;}
      const {e,c}=delayed.splice(i,1)[0];execute(e,c);
    }
    if(outcome)return;
    for(const key of held)fire('hold',{key});
    for(const b of bodies){
      if(b.removed)continue;
      const {drift,at,force}=b.spec;
      if(drift)b.rb.setNextKinematicTranslation(vector(at.map((a,i)=>a+drift.by[i]*Math.sin(tick*dt*Math.PI*2/drift.period))));
      if(b.dynamic&&force)b.rb.applyImpulse(vector(force,dt),true);
    }
    for(const z of zones)if(!z.removed)for(const b of dynamic){
      if(!b.removed&&match(b,z.spec.zoneTarget)&&pairs.has(pair(b,z)))b.rb.applyImpulse(vector(z.spec.zone,dt),true);
    }
    for(let i=0;i<pulses.length;)if(sweep(pulses[i]))i++;else pulses.splice(i,1);
    world.step(queue);
    // Avoid calling back into Rapier while its event queue is being drained.
    const changes=[];
    queue.drainCollisionEvents((h1,h2,start)=>changes.push([handles.get(h1),handles.get(h2),start]));
    for(const [a,b,start] of changes){
      if(!a||!b)continue;
      const key=pair(a,b);
      if(start)pairs.add(key);else pairs.delete(key);
      emit(start?'enter':'exit',{a:a.id,b:b.id});
      if(!a.removed&&!b.removed)fire(start?'enter':'exit',{self:a,other:b});
    }
    for(const b of dynamic)if(!b.removed){
      const v=b.speed;
      // Let small per-step forces build up. Settle only a slowing or coasting body.
      b.accelerating=v>(b.lastSpeed??0)+1e-7;
      b.lastSpeed=v;
      if(v>0&&v<rest&&!b.accelerating)b.rb.setLinvel(vector([0,0]),false);
    }
    fire('step');
    if(quiet())fire('idle');
  }
  try{fire('start');}catch(e){dispose();throw e;}
  function advance(seconds){
    check(num(seconds,0,600)&&!disposed,'时长无效或已释放');
    credit+=seconds*HZ;
    while(credit>=1-1e-8&&!outcome){credit--;step();}
    return events.splice(0);
  }
  return {spec,stage,stages:scenes.length,world,bodies,byId,pulses,vars,input,advance,dispose,
    get outcome(){return outcome;},get quiet(){return quiet();},get lastInput(){return lastInput;},
    get message(){return message;},get time(){return tick*dt;},
    snapshot:()=>({stage,time:tick*dt,vars:{...vars},outcome,quiet:quiet(),pending:delayed.length,pulses:pulses.length,
      bodies:bodies.filter(b=>!b.removed&&!b.wall).map(b=>({id:b.id,at:b.at,velocity:b.velocity,marked:b.marked}))})};
}
