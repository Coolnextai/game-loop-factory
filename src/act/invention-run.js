// An authored work uses the ordinary scene, world save, F targeting and
// choice UI. Only physics decides when an area is entered or a roll starts.
import { compileInvention, enabled, satisfies, transition, RANGE } from './invention.js';

const symbols={'@':'在','>=':'≥','<=':'≤','!=':'≠'};
const format = ({key,op,n})=>key+(symbols[op] || op)+n;
const describe = rules=>rules.map(format).join('，');
const bound = n=>Number.isFinite(n) && Math.abs(n)<100;

export function createInvention({level,hero,combat,world}) {
  const data=level.invention, book=compileInvention(data);
  const variable=new Set(book.rules.flatMap(r=>r.effects.map(e=>e.key)));
  const events=[], keep=world.kept();
  const fresh=()=>({state:book.initial, ticks:0, inside:[], started:false});
  let save=keep.invention ||= fresh();
  let menu=null, pending=null, rolling=false, closed=false;
  const position = p => {
    const f=p.to ? 1-Math.abs(save.ticks/(60*p.seconds)%2-1) : 0;
    const x=p.x+(p.to?p.to[0]-p.x:0)*f, z=p.z+(p.to?p.to[1]-p.z:0)*f;
    return [x,level.groundAt(x,z) ?? 0,z];
  };
  const visible = p=>satisfies(save.state,p.when);
  const distance = p=>{
    const [x,y,z]=position(p);
    return Math.abs(hero.feet[1]-y)>3 ? Infinity : Math.hypot(hero.feet[0]-x,hero.feet[2]-z);
  };
  const here = rule=>rule.at==='全场' || book.sites.some(p=>p.name===rule.at && visible(p) && distance(p)<=RANGE);
  const options = ()=>book.rules.filter(r=>r.on==='互动' && here(r) && !(r.once && save.state.used.includes(r.id)));
  const controls = ()=>save.state.end ? [] : options();
  const near = ()=>book.sites.filter(p=>visible(p) && distance(p)<=RANGE).sort((a,b)=>distance(a)-distance(b));
  const end = ()=>save.state.end ? save.state.end.result==='胜'?'won':'lost' : null;
  const summary = ()=>Object.entries(save.state.values).map(([k,v])=>k+(typeof v==='number'?' ':'在')+v).join(' · ');
  const detail = r=>[r.when.length?'需 '+describe(r.when):'',describe(r.effects),r.once?'限一次':''].filter(Boolean).join(' · ');
  function apply(r) {
    const was=save.state;
    const next=transition(book,was,r);
    if (was===next) return;
    save.state=next;
    const changes=r.effects.map(({key})=>({key,from:was.values[key],to:next.values[key]}));
    world.emit('action-result',{name:r.name,at:r.at,on:r.on,changes,result:end()});
    // The status line reflects periodic changes. Do not flood the toast queue.
    if (r.on!=='每秒' || r.once || r.text)
      events.push({type:'action-result',text:r.text || r.name+' · '+describe(r.effects)});
  }
  if (Array.isArray(save.at) && save.at.length===3 && save.at.every(bound)) {
    const [x,,z]=save.at;
    const y=level.groundAt(x,z);
    if (Number.isFinite(y)) hero.teleport([x,y,z],level.spawnYaw);
  }
  function step(dt,intent) {
    events.length=0;
    if (menu || end()) return;
    const roll=combat?.hero?.act?.kind==='roll';
    const jump=hero.jumping && hero.jumpT<=dt+1e-6;
    const moved=Math.hypot(hero.feet[0]-level.spawn[0],hero.feet[2]-level.spawn[2])>.1;
    if (!save.started && !intent.talkPressed && !jump && !roll && !moved) return;
    save.started=true;
    save.ticks++;
    save.at=[...hero.feet];
    const was=save.inside;
    save.inside=near().map(p=>p.name);
    // Only one explicit interaction per input. Recheck position and guards
    // after a selection, before advancing the rest of the world.
    const selected=pending;
    pending=null;
    if (selected && here(selected)) apply(selected);
    const fired = r=>{
      if (r.on==='进入') return !was.includes(r.at) && save.inside.includes(r.at);
      if (r.on==='离开') return was.includes(r.at) && !save.inside.includes(r.at);
      if (r.at!=='全场' && !save.inside.includes(r.at)) return false;
      return r.on==='每秒' && save.ticks%60===0 || r.on==='翻滚' && roll && !rolling || r.on==='跳跃' && jump;
    };
    for (const r of book.rules) if (fired(r)) apply(r);
    rolling=roll;
    if (!selected && intent.talkPressed && !end()) {
      const rows=options();
      if (rows.length>1) menu=rows;
      else if (rows.length) {
        if (enabled(book,save.state,rows[0])) apply(rows[0]);
        else events.push({type:'blocked',text:rows[0].name+' · 需要 '+describe(rows[0].when)});
      }
    }
  }
  function choice() {
    const outcome=save.state.end;
    if (outcome && !closed) return {title:(outcome.result==='胜'?'胜利':'失败')+' · '+data.title,
      about:outcome.text+'　'+summary(),options:[{name:'再来一局',text:'从初始状态重新开始'}],skip:'查看现场'};
    if (menu==='guide') return {title:data.title,about:data.goal+'　'+summary(),guide:true,restart:save.started,
      options:[
        {name:'操作',text:(book.sites.length?'走进地上的光圈。':'')+'互动用 F 或屏幕上的动作键。'+(book.rules.some(r=>r.on==='每秒')?'第一次行动开始计时，查看玩法时暂停。':'')},
        ...book.endings.map(e=>({name:e.result==='胜'?'胜利':'失败',text:describe(e.when)})),
        ...book.rules.map(r=>({name:r.at+' · '+r.on+(r.on===r.name?'':' · '+r.name),text:save.state.used.includes(r.id)?'已完成':detail(r)})),
      ],skip:'返回游戏'};
    if (!menu) return null;
    return {title:'选择行动',about:summary(),options:menu.map(r=>({name:r.name,text:r.at+' · '+detail(r),short:!enabled(book,save.state,r)}))};
  }
  return {
    events,step,choice,
    get end(){return end();},
    showGuide(){ if (end()) closed=false; else if (!menu) menu='guide'; },
    choose(i) {
      if ((end() && !closed && i===0) || (menu==='guide' && i===-1)) {
        keep.invention=save=fresh();
        menu=pending=null; rolling=closed=false;
        return {restartInvention:true};
      }
      if (!Array.isArray(menu) || !menu[i] || !enabled(book,save.state,menu[i])) return;
      pending=menu[i]; menu=null;
    },
    cancel(){ menu=null; if (end()) closed=true; },
    reset(){ menu=pending=null; rolling=false; },
    reach(){return controls().length ? distanceToInteraction() : Infinity;},
    act(){const a=controls();return a.length===1?(a[0].name.length<=6?a[0].name:'互动'):'选择行动';},
    spot(){
      const p=near().find(site=>controls().some(r=>r.at===site.name));
      return p ? {at:position(p),h:3.1,name:p.name} : null;
    },
    text(){return '';},
    readout(){return {...structuredClone(save.state),end:end(),ticks:save.ticks};},
    // Static facts remain visible in the guide. Keep the live HUD for
    // values the player or the world can actually change.
    chips(){return Object.entries(save.state.values).filter(([k])=>variable.has(k))
      .map(([k,v],i)=>({id:'value-'+i,text:k+(typeof v==='number'?' ':'在')+v}));},
    shapes(){
      return book.sites.filter(visible).map(p=>{
        const actions=book.rules.filter(r=>r.at===p.name);
        const ready=actions.find(r=>enabled(book,save.state,r));
        return {id:p.name,type:'landmark',name:p.name,at:position(p),look:p.look,range:RANGE,
          hot:distance(p)<=RANGE,active:!actions.length || !!ready,
          hint:ready ? (ready.name===ready.on ? ready.on : ready.on+' · '+ready.name) : actions.length?'暂无行动':''};
      });
    },
  };
  function distanceToInteraction(){
    const p=near().find(site=>controls().some(r=>r.at===site.name));
    return p ? distance(p) : 100;
  }
}
