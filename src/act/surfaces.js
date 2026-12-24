// The same ground receives a poured load, a cast, a trap or a companion hit.
// A connected component is visited once per impulse. No renderer, wall clock,
// actor IDs or campaign names enter the reaction table.
import { activeActor } from './react.js';

export const elements = {
  water:{name:'泼水', text:'铺水导雷，遇火升起蒸汽', color:'#56cbe3', arrow:'水箭', beats:['火']},
  ice:{name:'凝冰', text:'减速，水洼结冰后能短暂冻住敌人', color:'#b8f8ff', arrow:'冰箭', beats:['风']},
  fire:{name:'引火', text:'点燃相连的油，融冰成水', color:'#ff9148', arrow:'火箭', beats:['冰','雷']},
  thunder:{name:'落雷', text:'打断敌人，沿相连的水洼传导', color:'#cba0ff', arrow:'雷箭', beats:['岩','冰']},
};
const life = {spark:.56, water:45, oil:75, fire:4, blaze:10, frost:5, ice:12, steam:4};
const names = {water:'水洼 · 可凝冰或导雷', oil:'油迹 · 可引火', fire:'火焰', blaze:'油火蔓延', frost:'霜地', ice:'水洼结冰', steam:'蒸汽 · 灭火并减速'};
const changes = {
  fire:{oil:'blaze',ice:'water',frost:'water',water:'steam'},
  ice:{water:'ice',fire:'steam',blaze:'steam'},
  water:{fire:'steam',blaze:'steam',ice:'ice',frost:'ice'},
  oil:{fire:'blaze',blaze:'blaze'}
};
const dist = (a,b) => Math.hypot(a[0]-b[0],a[2]-b[2]);
const near = (a,b,r) => Math.abs(a[1]-b[1]) < 1.4 && dist(a,b) <= r;
const burning = kind => kind==='fire' || kind==='blaze';

export function createSurfaces({combat, react, release, tell, bind}) {
  const pools = [];
  let tick=0, serial=0;
  function set(p, kind) {
    p.heat?.off();
    if(kind!=='water'){p.charge=0;p.root=false;}
    p.kind=kind; p.life=life[kind]; p.left=p.life;
    p.heat=burning(kind) ? react.source({id:p.id,on:'fire',at:p.at,r:p.r}) : null;
    p.frozen=kind==='ice' ? new Set() : null;
  }
  function remove(p) {
    p.heat?.off();
    pools.splice(pools.indexOf(p),1);
  }
  // Slots are bounded in both simulation and view, even during free exploration.
  function add(kind,at,r) {
    if(pools.length===16) remove(pools.reduce((a,b)=>a.left<b.left?a:b));
    const p={id:'surface-'+serial++,at:[...at],r,activated:new WeakSet()};
    set(p,kind);pools.push(p);
    return p;
  }
  // Retain the actual spanning tree of the reaction. Never infer a
  // connection in the renderer just because two circles look close.
  function connected(seed,kind) {
    const found=new Map(seed.map(p=>[p,null]));
    for(const p of found.keys()) for(const q of pools) {
      if(q.kind===kind && !found.has(q) && near(q.at,p.at,p.r+q.r))found.set(q,p);
    }
    return found;
  }
  const patch=(p,via)=>({at:p.at,r:p.r,kind:p.kind,via:via?.at});
  function live(f) { return activeActor(f) && !f.pet && !f.obscured && !react.has(f,'flies'); }
  // small: an arrow's patch, with less in it than a whole scroll: { dmg, life (s) }.
  function apply(key,at,r=1.8,contact=false,emitter=null,small=null) {
    const power=small?.dmg ?? (contact?1:3);
    // Passive contacts only transform an existing material. A pet never
    // leaves a new area of damage on every ordinary shot.
    const touched=pools.filter(p=>near(p.at,at,p.r+(contact?r:.32)) && !(emitter && p.activated.has(emitter)));
    if(key==='thunder') {
      const water=connected(touched.filter(p=>p.kind==='water'),'water');
      if(contact && !water.size)return 0;
      const patches=[];
      for(const [p,via] of water){
        p.charge=.72;p.root=!via;
        patches.push(patch(p,via));
      }
      const hits=combat?.thunder(contact ? -1 : r,{dmg:power,poise:4},at,
        f=>live(f) && [...water.keys()].some(p=>near(p.at,f.ch.feet,p.r))) || [];
      if(!water.size) {
        const flash=add('spark',at,r);
        flash.charge=flash.life;flash.root=true;patches.push(patch(flash));
      }
      tell(water.size?'水面导雷 · '+water.size+' 片':'落雷',at,{hits,kind:key,patches,small:!!small});
      return water.size;
    }
    const result=changes[key];
    if(!result) return 0;
    const changed = new Set(), patches=[];
    for(const p of touched) {
      const next=result[p.kind];
      if(!next || next===p.kind || changed.has(p))continue;
      const group=next==='blaze' ? connected([p],'oil')
        : (next==='ice' && p.kind==='water') || (next==='water' && p.kind==='ice') ? connected([p],p.kind) : [[p,null]];
      for(const [q,via] of group){
        if(emitter)q.activated.add(emitter);
        set(q,next);changed.add(q);patches.push(patch(q,via));
      }
    }
    if(!changed.size && !contact) {
      const kind=key==='ice'?'frost':key;
      const old=touched.find(p=>p.kind===kind && dist(p.at,at)<.8);
      const p=old || add(kind,at,r);
      if(old) {old.activated=new WeakSet();set(old,kind);}
      if(small?.life && !old)p.left=p.life=Math.min(p.left,small.life);
      changed.add(p);patches.push(patch(p));
    }
    if(changed.size) {
      const kind=changed.values().next().value.kind;
      tell(names[kind]+(changed.size>1?' · '+changed.size+' 片':''),at,{kind,patches,small:!!small});
    }
    return changed.size;
  }
  function step(dt,builds) {
    for(let i=pools.length-1;i>=0;i--){
      const p=pools[i];
      p.charge=Math.max(0,(p.charge || 0)-dt);
      if((p.left-=dt)>0)continue;
      if(p.kind==='ice') set(p,'water');
      else remove(p);
    }
    tick+=dt;
    if(tick<.25)return;
    const elapsed=tick;tick=0;
    // A permanent heat/cold source only consumes fresh material once.
    // Heat takes precedence on fresh water where traps overlap. Building
    // the same two traps in reverse order must give the same result.
    for(const hot of [true,false]) for(const b of builds) {
      const key=b.def.prime;
      if(!key || (key==='fire')!==hot)continue;
      const r=b.def.fire?.r ?? b.def.slows?.r;
      if(key==='fire') release(b.at,r);
      // A new pour, another trap, or a moved trap can prime this patch.
      // Do not undo a player's melt every quarter second or refresh it forever.
      if(pools.length)apply(key,b.at,r,true,b.at);
    }
    for(const p of [...pools]) if(burning(p.kind)) release(p.at,p.r);
    if(!combat || !pools.length)return;
    for(const f of combat.foes) if(live(f)) {
      let burn=0,source;
      for(const p of pools) if(near(p.at,f.ch.feet,p.r)) {
        // A continuous oil strip is one exposure, including at a seam.
        if(burning(p.kind)){
          const power=p.kind==='blaze'?3:1.5;
          if(power>burn){burn=power;source=p;}
        }
        if(p.kind==='ice' || p.kind==='frost' || p.kind==='steam'){
          f.slowT=Math.max(.45,f.slowT || 0);
          f.slowBy=Math.min(f.slowBy ?? 1,p.kind==='ice'?.27:p.kind==='steam'?.68:.55);
          if(p.frozen && !p.frozen.has(f) && !f.def.boss && !f.def.fixed){
            p.frozen.add(f);
            if(f.freeze<.8)bind?.(f,p);
            f.freeze=Math.max(f.freeze,.8);
          }
        }
      }
      if(burn){
        if(react.has(f,'fearsFire'))react.emit({on:'fire',at:source.at,by:source.id,only:[f.id]},burn*elapsed);
        else if(source.kind==='blaze')combat.strike(f.id,{dmg:1.5*elapsed},source.at,'blaze');
      }
    }
  }
  function restore(rows) {
    for(const {kind,at,r,left,charge,root} of rows)
      Object.assign(add(kind,at,r),{left,charge,root});
  }
  return {apply,step,pools,restore,clear(){while(pools.length)remove(pools[0]);tick=0;}};
}
