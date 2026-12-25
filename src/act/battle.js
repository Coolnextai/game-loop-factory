// Possession changes who supplies intent. A role, its side, physics body,
// current actions, cooldowns and damage always belong to the original unit.
import {activeFoe} from './react.js';
import {roomAt} from './ui.js';

// Assemble an isolated exercise from authored force lists. The same wave
// budget, pool generation, physical actors and chapter rules still apply.
export function battleSpec(spec,index=0) {
  // Drills are run from a parked campaign. Only the campaign owns a calendar.
  if(spec.waves?.watch?.clock){
    const {clock,...watch}=spec.waves.watch;
    spec={...spec,waves:{...spec.waves,watch}};
    // A drill is about the line. Nothing out in the field, nobody sent ahead.
    if(spec.wilds)spec={...spec,wilds:null,pieces:spec.pieces.filter(p=>p.site==null)};
  }
  const squad=spec.line?.squad, profile=squad?.challenges?.[index-1];
  if(!profile)return spec;
  const waves=spec.waves;
  const scale=table=>table.map(w=>({...w,budget:Math.ceil(w.budget*profile.factor)}));
  const chapters=waves.watch.chapters.map(c=>({...c,table:scale(c.table || waves.table)}));
  const columns=Object.fromEntries(Object.entries(squad.columns).map(([lane,rows],i)=>
    [lane,rows.map((_,j)=>profile.columns[(i+j)%profile.columns.length])]));
  return {...spec,line:{...spec.line,squad:{...squad,columns}},
    waves:{...waves,table:scale(waves.table),watch:{...waves.watch,chapters}}};
}

const formations={
  screen:[2,1,3,7,11,13,6,8,0,4],
  wedge:[2,6,8,10,14,7,12,11,13],
  column:[2,7,12,3,8,13,1,6,11],
};
const carryPlan=(from,to)=>{
  for(const key of ['lane','anchor','order','target','heading','via'])to[key]=from[key];
};
const priority=['shield','breach','rider','captain','archer','battery','mortar'];
const width=5, step=1.95;
const files=[0,.65,-.65,1.25,-1.25,2,-2,3,-3,4,-4].map(d=>[d,0]);
// Only the obstructed soldier sidesteps. Keep the command flag at the
// chosen point and re-form the original ranks once free of the obstacle.
const openFiles=[...files,...[0,-1,1,-2,2,-3,3,-4,-5].flatMap(d=>[[d,step],[d,-step]])];
// A soldier's own place, [side, ahead] of the banner. The grid is where a
// drill puts him, a hand-picked place overrides it until the next drill.
const cell=i=>[(i%width-2)*step,step*(1-Math.floor(i/width))];
const placeOf=(team,f)=>team.places.get(f) || cell(team.slots.indexOf(f));
// How far a soldier can stand from the banner and still march with it.
export const LEASH=10;
function company(soldiers) {
  const team={lane:soldiers[0].lane,heading:0,soldiers,anchor:null,order:'auto',target:null,places:new Map()};
  team.form=kind=>{
    if(!formations[kind])return;
    const order=[...new Set([...formations[kind],...Array.from({length:Math.max(15,soldiers.length)},(_,i)=>i)])];
    team.slots=Array(Math.ceil(order.length/width)*width).fill(null);
    const rank=f=>priority.indexOf(f.squadRole);
    [...soldiers].sort((a,b)=>rank(a)-rank(b)).forEach((f,i)=>{team.slots[order[i]]=f;});
    team.kind=kind;
    team.places=new Map();
  };
  team.swap=(a,b)=>{
    if(!team.slots[a] || !(b in team.slots) || a===b)return;
    const f=team.slots[a],g=team.slots[b],places=new Map(team.places);
    for(const [who,at] of [[f,team.places.get(g)],[g,team.places.get(f)]])
      if(who && at)places.set(who,at);else places.delete(who);
    team.places=places;
    [team.slots[a],team.slots[b]]=[g,f];
    team.kind=null;
  };
  team.form('screen');
  return team;
}

// The front file sets the pace. Retain the offsets the player chose when
// the line wheels around the next bend. Never stack bodies at a blocked gate.
// An off-road detachment takes its own approach. Don't send it back to
// the original entry point after the first order ends.
export function approach(team,level) {
  if(!team.anchor)return team.lane;
  return {...team.lane,name:'野外',path:[team.anchor,level.line.guard.at]};
}
export function rankGrid(team,level){
  const [[x,z],[u,v]]=approach(team,level).path;
  const yaw=Math.atan2(u-x,v-z)+team.heading*Math.PI/9;
  const dx=Math.sin(yaw),dz=Math.cos(yaw);
  const spot=([side,ahead])=>[x+dx*ahead-dz*side,z+dz*ahead+dx*side];
  const local=([a,b])=>[(b-z)*dx-(a-x)*dz,(a-x)*dx+(b-z)*dz];
  return {yaw,spot,local,place:i=>spot(cell(i))};
}
export function deployment(team,level,phys,placed=[],reachable) {
  const {yaw,spot}=rankGrid(team,level);
  const banner=approach(team,level).path[0];
  const rows=team.slots.flatMap(f=>f?[{f,free:team.places.has(f),in:placeOf(team,f)}]:[]);
  const row=r=>Math.round(r.in[1]/step);
  rows.sort((a,b)=>row(b)-row(a) || Math.abs(a.in[0])-Math.abs(b.in[0]));
  // The drilled ranks stand first. Someone placed by hand steps around them.
  for(const r of [...rows.filter(r=>!r.free),...rows.filter(r=>r.free)]){
    const {radius,height}=r.f.ch.T,checked=team.anchor || r.free;
    for(const [advance,side] of checked?openFiles:files){
      const [a,b]=spot([r.in[0]+side,r.in[1]+advance]);
      const y=level.groundAt(a,b);
      if(!Number.isFinite(y) || placed.some(p=>Math.hypot(p.at[0]-a,p.at[2]-b)<p.f.ch.T.radius+radius+.2))continue;
      if(phys.bodyBlocked([a,y+.36,b],radius,height-.32,r.f.ch.collider))continue;
      const at=[a,y+.12,b];
      if(checked && (roomAt(level.rooms,at) || phys.waterAt?.(at) || (reachable && !reachable(r.f,at,banner))))continue;
      r.at=at;break;
    }
    if(!r.at)return null;
    r.yaw=yaw;
    r.slot={wing:rows[0].in[0]-r.in[0],back:rows[0].in[1]-r.in[1]};
    placed.push(r);
  }
  return rows;
}

export function createBattle({cb,level,line,waves,mods,world,reset}) {
  const ranks=line.ranks,orders=ranks.orders;
  const field=mods.find(m=>m.id==='field'), pets=mods.find(m=>m.id==='pets');
  let exercise=false,defending=false,watch=false,controlled=null,focus=null,plan=null;
  const live=()=>ranks.units.filter(activeFoe);
  const release=()=>{if(controlled)controlled.pilot=null;controlled=null;};
  const over=()=>!exercise && !defending?null:line.lost?'attack':waves.held?'defence':null;
  const stop=()=>{release();focus=null;};
  function choose(f,manual=true){
    if(!exercise || over() || plan || !(f===cb.hero && !manual || ranks.units.includes(f) && activeFoe(f)))return false;
    release();focus=f;
    if(manual)controlled=f;
    return true;
  }
  function prepare(){
    const ids=new Set(waves.muster());
    const groups=new Map();
    for(const f of ranks.units){
      if(!ids.has(f.id) || !f.dormant)continue;
      if(!groups.has(f.lane))groups.set(f.lane,[]);
      groups.get(f.lane).push(f);
    }
    if(!groups.size)return;
    const teams=[...groups.values()].map(company);
    stop();
    plan={teams,ids,selected:teams[0].soldiers[0],wave:waves.readout().wave+1};
  }
  const fieldArea=level.line.squad.tactics?.field;
  function inField([x,z],margin=0){
    if(!fieldArea || !Number.isFinite(x+z))return false;
    const [cx,cz]=level.line.guard.at;
    const d=Math.hypot(x-cx,z-cz);
    return d>=fieldArea.near-margin && d<=fieldArea.far+margin &&
      !roomAt(level.rooms,[x,level.groundAt(x,z),z]) &&
      orders.targets().every(t=>Math.hypot(x-t.at[0],z-t.at[2])>=fieldArea.clear);
  }
  // A room can be big enough to fit an engine while the door is too
  // narrow for it to leave. Check the actual body on its navigation mesh,
  // accepting a partial path to the defensive perimeter around the fire.
  function connected(f,p,flag){
    if(!cb.nav || !orders)return true;
    const goal=orders.guard.at;
    const nav=cb.nav.for(f.ch.T,{overBodies:f.ch.overBodies});
    if(flag){
      // A free spot across a wall would split the unit before it moves.
      const [x,z]=flag;
      if(!nav.straight([x,level.groundAt(x,z),z],p))return false;
    }
    const path=nav.path(p,goal);
    return path?.points.some(q=>Math.hypot(q[0]-goal[0],q[2]-goal[2])<15);
  }
  function layout(teams=plan?.teams) {
    if(!plan || !teams?.length)return;
    const placed=[],result=[],remaining=new Set(plan.ids);
    for(const team of teams){
      const roster=team.slots.filter(Boolean);
      if(!roster.length || roster.length!==team.soldiers.length ||
        !roster.every(f=>team.soldiers.includes(f) && remaining.delete(f.id)))return;
      if(team.anchor && !inField(team.anchor))return;
      if(team.order==='siege' && !orders?.targets().includes(team.target))return;
      const rows=deployment(team,level,cb.phys,placed,connected);
      if(!rows || team.anchor && rows.some(({at})=>!inField([at[0],at[2]],5)))return;
      result.push({team,rows});
    }
    if(!remaining.size)return result;
  }
  // Preview, release and launch all validate a complete wave. A failed
  // move or split must never lose a soldier or wake half a column.
  // A draft never touches the dormant bodies. Keep these small checkpoints
  // in memory only while the current wave is on the field.
  const history=[];
  function remember(){
    const selected=plan.selected;
    const rows=plan.teams.map(t=>[t,{...t,slots:t.slots.slice()}]);
    return ()=>{plan.selected=selected;plan.teams=rows.map(([t,state])=>Object.assign(t,state));};
  }
  function edit(apply){
    if(!plan)return false;
    const rollback=remember();
    if(!apply() || !layout()){rollback();return false;}
    history.push(rollback);
    if(history.length>32)history.shift();
    return true;
  }
  function restore(){
    if(!plan || !history.length)return false;
    history.pop()();
    return true;
  }
  function draftMove(team,point,split=false){
    if(!plan?.teams.includes(team) || !inField(point))return false;
    const copy=[...plan.teams],i=copy.indexOf(team);
    let moving={...team};
    if(split){
      const part=split===true?[plan.selected]:split;
      if(!Array.isArray(part) || !part.length || part.length>=team.soldiers.length ||
          !part.every(f=>team.soldiers.includes(f)))return false;
      moving=company([...part]);
      copy[i]=company(team.soldiers.filter(f=>!part.includes(f)));
      carryPlan(team,copy[i]);
      copy[i].slots=team.slots.map(f=>part.includes(f)?null:f);
      copy[i].places=new Map([...team.places].filter(([f])=>!part.includes(f)));
      copy[i].kind=team.kind;
      copy.push(moving);
    }else copy[i]=moving;
    moving.anchor=point;
    return copy;
  }
  function deploy(team,point,split=false){
    const copy=draftMove(team,point,split);
    return edit(()=>{
      if(!copy)return false;
      if(split){
        plan.teams=copy;
        const part=copy.at(-1).soldiers;
        if(!part.includes(plan.selected))plan.selected=part[0];
      }else team.anchor=point;
      return true;
    });
  }
  // Move part of a team without taking it out of the team. Several soldiers
  // keep their spacing. Too far to march together: stop at the leash.
  function shifted(team,unit,point){
    if(!plan?.teams.includes(team) || !Array.isArray(unit) || !unit.length || !point?.every(Number.isFinite) ||
      !unit.every(f=>team.soldiers.includes(f)))return;
    const at=unit.map(f=>placeOf(team,f)),[side,ahead]=rankGrid(team,level).local(point);
    const mid=[0,1].map(k=>at.reduce((n,p)=>n+p[k],0)/at.length);
    const far=Math.hypot(side,ahead),k=far>LEASH?LEASH/far:1;
    const places=new Map(team.places);
    unit.forEach((f,i)=>places.set(f,[at[i][0]-mid[0]+side*k,at[i][1]-mid[1]+ahead*k]));
    return {places,kind:null,edge:k<1};
  }
  function shift(team,unit,point){
    const next=shifted(team,unit,point);
    return edit(()=>{
      if(!next)return false;
      team.places=next.places;team.kind=null;
      if(!unit.includes(plan.selected))plan.selected=unit[0];
      return true;
    });
  }
  function reform(team,{form,heading,swap,lane}){
    if(!plan?.teams.includes(team))return false;
    return edit(()=>{
      if(lane && level.line.lanes.includes(lane) && lane.path.length>1){
        team.lane=lane;team.anchor=null;
      }else if(form && Object.hasOwn(formations,form))team.form(form);
      else if(Number.isFinite(heading))team.heading=heading;
      else if(swap && team.slots[swap[0]] && swap[1] in team.slots && swap[0]!==swap[1])team.swap(...swap);
      else return false;
      return true;
    });
  }
  function mark(team,target){
    if(!orders || !plan?.teams.includes(team))return false;
    return edit(()=>{
      team.order=!target?'auto':target===orders.guard?'press':'siege';
      team.target=team.order==='siege'?target:null;
      if(!target)team.via=null;
      return true;
    });
  }
  // Mid-battle a thumb points roughly, and whoever stands on the spot now will
  // have moved. Take the nearest place the whole unit can stand.
  function nearby(unit,[x,z]){
    for(const r of [0,1.2,2.2,3.2])for(let i=0;i<(r?8:1);i++){
      const a=i*Math.PI/4,at=via(unit,[x+r*Math.sin(a),z+r*Math.cos(a)],true);
      if(at)return at;
    }
  }
  function via(unit,point,passing=false){
    if(!fieldArea)return;
    const [x,z]=point,[gx,gz]=level.line.guard.at,y=level.groundAt(x,z);
    if(!Number.isFinite(x+y+z) || Math.hypot(x-gx,z-gz)>fieldArea.far)return;
    if(roomAt(level.rooms,[x,y,z]) || unit.some(f=>
      cb.phys.bodyBlocked([x,y+.36,z],f.ch.T.radius,f.ch.T.height-.32,f.ch.collider,passing)))return;
    // One path for each size of body, not one for each soldier.
    const sizes=new Map(unit.map(f=>[f.ch.T.radius+'/'+f.ch.T.height+'/'+!!f.ch.overBodies,f]));
    if([...sizes.values()].some(f=>!connected(f,[x,y,z])))return;
    return [x,y,z];
  }
  function waypoint(team,point){
    if(!plan?.teams.includes(team) || !fieldArea)return false;
    const at=via(team.soldiers,point);
    if(!at)return false;
    return edit(()=>{
      team.via=at;
      if(team.order!=='siege')team.order='press';
      return true;
    });
  }
  function merge(from,to){
    if(!plan || from===to || ![from,to].every(t=>plan.teams.includes(t)))return false;
    const group=company([...to.soldiers,...from.soldiers]);
    carryPlan(to,group);
    group.slots=to.slots.slice();
    group.places=new Map(to.places);
    for(const f of from.soldiers){
      if(!group.slots.includes(null))group.slots.push(...Array(width).fill(null));
      group.slots[group.slots.indexOf(null)]=f;
    }
    group.kind=null;
    const copy=plan.teams.filter(t=>t!==from).map(t=>t===to?group:t);
    return edit(()=>{plan.teams=copy;return true;});
  }
  function launch(manual=true) {
    if(!plan || over() || !waves.canCall())return false;
    const draft=layout();
    if(!draft || !draft.some(({team})=>team.soldiers.includes(plan.selected)))return false;
    orders?.regroup(draft.map(({team})=>team.soldiers));
    for(const {team,rows} of draft){
      const lane=approach(team,level);
      rows.forEach(({f,at,yaw,slot},i)=>{
        f.home=at;f.homeYaw=yaw;f.lane=lane;f.li=1;
        ranks.arrange(f,rows[0].f,i,slot);
      });
    }
    const chosen=plan.selected;
    waves.call();plan=null;history.length=0;
    for(const {team} of draft)if(team.order!=='auto'){
      orders.issue(orders.team(team.soldiers[0]),'all',team.order,team.target,null,team.via);
    }
    return choose(chosen,manual);
  }
  // A drill uses its own scene, never an undo log. Include unsaved works,
  // stationed companions, cargo and supplies as they stand before nightfall.
  function snapshot(){
    if(exercise || defending || !waves.waitingForCall() || line.moving || field?.priority)return null;
    const meta=structuredClone(world.meta());
    (meta.world[level.name]??={}).forts=line.fortRows();
    return {meta,field:field?.snapshot(),posts:line.garrison(),party:pets?.readout().roster,
      mandates:line.industry?.sites.filter(s=>s.armed).map(s=>[s.b.id,s.armed]) || [],
      hero:{feet:[...cb.hero.ch.feet],yaw:cb.hero.ch.yaw,hp:cb.hero.hp,stamina:cb.hero.stamina}};
  }
  function begin(copy,defence=false){
    if(exercise || defending || !waves.waitingForCall() || !copy)return false;
    if(copy.meta.world[level.name].forts.filter(r=>!r.ruin).length!==line.placements().length)return false;
    field?.restoreField(copy.field);
    const h=copy.hero;
    cb.hero.ch.teleport(h.feet,h.yaw);
    Object.assign(cb.hero,{hp:h.hp,stamina:h.stamina});
    pets?.restoreOrders(copy.party);
    for(const [id,place] of copy.posts)if(!line.station(id,place,true))return false;
    for(const [id,item] of copy.mandates)line.industry.assign(id,item);
    if(defence){defending=true;reset();return true;}
    prepare();
    if(!plan)return false;
    exercise=true;reset();return true;
  }
  return {
    live,choose,snapshot,begin,launch,orders,layout,deploy,shift,merge,waypoint,fieldArea,inField,mark,reform,restore,
    get canRestore(){return !!history.length;},
    previewMove(team,point,split){
      const copy=draftMove(team,point,split);
      return copy && layout(copy);
    },
    previewShift(team,unit,point){
      const next=shifted(team,unit,point),rows=next && layout(plan.teams.map(t=>t===team?{...t,...next}:t));
      return rows && {rows,edge:next.edge};
    },
    get defending(){return defending;},
    issue(team,scope,kind,target,point){
      if(!orders || !exercise || plan || over())return false;
      const route=point && orders.active().includes(team) && nearby(orders.roster(team,scope),point);
      if(point && !route)return false;
      return orders.issue(team,scope,kind,target,controlled,route);
    },
    counter(f){
      if(!orders || exercise || line.lost || waves.held || (f && !line.threats.includes(f)))return false;
      line.order('intercept',f);
      return line.intercept===(f || null);
    },
    lanes:level.line.lanes.filter(l=>l.path.length>1),
    get plan(){return plan;},
    get exercise(){return exercise;},
    get result(){return over();},
    get delegated(){return exercise || watch;},
    get controlled(){return controlled;},
    get focus(){return focus;},
    get info(){return focus && ranks.info(focus);},
    watch(){
      if(exercise || field?.priority || line.moving || line.lost || waves.held)return false;
      if(!watch)reset();
      watch=true;focus=cb.hero;return true;
    },
    resume(){if(watch){watch=false;stop();reset();}},
    input(it,pilot){
      if(controlled && activeFoe(controlled))controlled.pilot={
        move:it.move || [0,0],yaw:it.centerYaw ?? it.camYaw ?? controlled.ch.yaw,
        attack:!!(it.attack || it.attackPressed),guard:!!it.guard
      };
      return pilot.step();
    },
    // Called after the common combat, wave and building step, including
    // the case where the last soldier and the objective fall together.
    settle(){
      if(!exercise){
        if(watch && (line.lost || waves.held))this.resume();
        return;
      }
      if(over()){stop();return;}
      if(plan)return;
      if(waves.intermission){prepare();return;}
      if(focus && focus!==cb.hero && !activeFoe(focus)){
        const fallen=controlled;
        release();focus=live()[0] || cb.hero;
        if(fallen && focus!==cb.hero)return fallen;
      }
    }
  };
}
