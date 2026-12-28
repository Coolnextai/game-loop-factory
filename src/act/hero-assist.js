// Detached view: send the same movement, aim and attack inputs as a player.
// No direct damage, position writes, wave calls, purchases or item use.
import {WEAPONS} from './weapons.js';
import {turning} from './chains.js';
import {shotVelocity} from './ballistics.js';

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const still=()=>({move:[0,0]});

export function createGuardPilot(cb,mods,guard,world,level=null) {
  const line=mods.find(m=>m.id==='line'),field=mods.find(m=>m.id==='field');
  const hero=cb.hero,ch=hero.ch;
  const anchor=[guard.at[0],0,guard.at[1]];
  let post,foe,route,waypoint,until,patrolIndex,switchAt,strafeAt,strafe;
  const weapon=id=>WEAPONS[world.items.get(id)?.fight?.weapon || 'blade'];
  const ranged=w=>!!(w?.aim || w?.cast);
  // Equip only weapons the player carries. Leave the selected
  // weapon in hand on takeover. Never cancel recovery to switch weapons.
  let preferred;
  function arm(far) {
    if(!world || ranged(hero.wpn)===far || cb.time<switchAt ||
       hero.act && hero.act.kind!=='aim')return;
    switchAt=cb.time+.45;
    const choices=world.bag.slots.filter(({item,n})=>n>0 &&
      world.items.get(item)?.slot==='weapon' && ranged(weapon(item))===far);
    const pick=choices.find(c=>c.item===preferred) || choices[0];
    if(pick && world.equip.put(pick.item))switchAt=cb.time+.8;
  }

  function reset() {
    post=[...ch.feet];foe=route=null;
    waypoint=null;until=cb.time+.5;patrolIndex=0;switchAt=strafeAt=0;strafe=1;
    preferred=world?.equip.slots.weapon;
    cb.lock=null;
    hero.buf.attack=0;hero.holdT=0;
    if(hero.act?.kind==='aim')hero.act=null;
    hero.wasAiming=false;
  }

  // Cache corners between short replans, except when someone moves cover.
  function toward(goal) {
    const p=ch.feet, nav=cb.nav;
    if(!route || route.version!==nav.version || route.until<=cb.time || distance(goal,route.goal)>1) {
      const path=nav.for(ch.T).path(p,goal);
      route={version:nav.version,until:cb.time+.22,goal:[...goal],points:path?.points || []};
    }
    while(route.points.length && distance(p,route.points[0])<.52)route.points.shift();
    const next=route.points[0] || goal;
    const d=distance(p,next);
    return d>.05?[(next[0]-p[0])/d,(next[2]-p[2])/d]:[0,0];
  }

  function patrol(p) {
    if(waypoint && (distance(p,waypoint)<.7 || cb.time>until)){
      waypoint=route=null;
      until=cb.time+1.25;
    }
    if(!waypoint && cb.time>=until) {
      const a=++patrolIndex*2.4, r=2.8+patrolIndex%3;
      const next=[post[0]+Math.sin(a)*r,post[1],post[2]+Math.cos(a)*r];
      const path=cb.nav.for(ch.T).path(p,next);
      if(!path?.reached || path.points.some(q=>distance(post,q)>6)){
        until=cb.time+.35;return still();
      }
      waypoint=next;until=cb.time+4;
    }
    return waypoint?{move:toward(waypoint),walk:true}:still();
  }

  function step() {
    if(hero.hp<=0 || hero.act?.kind==='down') {
      post=foe=route=waypoint=null;
      return still();
    }
    const p=ch.feet;
    if(!post || distance(post,p)>34){post=[...p];foe=route=waypoint=null;}
    if(field?.priority || line.lost || line.moving)return still();
    const home=distance(post,anchor)<23;
    let best=Infinity, target=null;
    // Read the visible wave early, but limit the *hero's* travel rather
    // than waiting until the enemy is already inside the fort.
    for(const f of line.threats) {
      const at=f.ch.feet, d=distance(p,at), risk=distance(anchor,at);
      if(f.obscured || (!home && distance(post,at)>17))continue;
      const score=d+.52*risk-(f===foe?2:0)-(f===line.marked?40:0)-
        (d<3.4?18:0)-(f.squadRole==='archer'?2:0)-
        (risk<3.3 ? 26 : f.gnawT>0?8:0)-
        (f.squadRole==='battery' && f.siegeDraw>0?6:0)-(f.squadRole==='mortar'?9:0);
      if(score<best){target=f;best=score;}
    }
    for(const f of cb.foes) {
      if(!f.aware || f.lane || f.dormant || f.gone || f.asleep || f.obscured || f.unseen>0 ||
         f.pet || f.catch || f.def.critter || f.def.rooted || f.act?.kind==='down' || f.hp<=0)continue;
      const d=distance(p,f.ch.feet), score=d-(f===foe?1:0);
      if(d>8 || distance(post,f.ch.feet)>10 || score>=best || !cb.clearLine(hero,f))continue;
      target=f;best=score;
    }
    if(target!==foe){
      foe=target;route=waypoint=null;
      until=cb.time+2;
    }
    if(!foe) {
      if(!waypoint && distance(p,post)>5)return {move:toward(post)};
      return patrol(p);
    }
    const at=foe.ch.feet, d=distance(p,at), yaw=Math.atan2(at[0]-p[0],at[2]-p[2]);
    const high=at[1]-p[1]>1.5;
    if(high || d>6.2)arm(true);
    else if(d<3.9)arm(false);

    const gun=hero.wpn.aim || hero.wpn.cast,a=hero.act;
    const reach=gun?Math.min(hero.wpn.draw?26:gun.lock || 23,gun.range*.93):hero.wpn.reach*.91+foe.ch.T.radius;
    const ready=d<=reach && cb.clearLine(hero,foe);
    const it={move:[0,0],camYaw:yaw,centerYaw:yaw,view:'shoulder',plain:true};
    // When only distant siege crews remain, the usual patrol boundary
    // can leave the guard shuffling behind the same piece of cover.
    // Break off the sortie immediately if a closer threat appears.
    const sortie=home && !ready && ['battery','archer','mortar'].includes(foe.squadRole) &&
      !line.threats.some(f=>f!==foe && !f.obscured && distance(anchor,f.ch.feet)<19);
    const center=home?anchor:post,limit=sortie?34:home?19:10;
    if(!ready) {
      const k=Math.min(1,limit/Math.max(.01,distance(center,at)));
      const goal=[center[0]+k*(at[0]-center[0]),at[1],center[2]+k*(at[2]-center[2])];
      if(distance(p,goal)>.55)it.move=toward(goal);
      else if(gun) {
        // At the patrol limit slide across the blocked line of sight.
        const side=Math.floor(cb.time/2.6)%2 ? 1 : -1;
        it.move=toward([p[0]+3*Math.cos(yaw)*side-Math.sin(yaw),p[1],p[2]-3*Math.sin(yaw)*side-Math.cos(yaw)]);
      }
    }
    if(gun) {
      const from=[p[0],p[1]+ch.T.height*.6,p[2]];
      const chest=[at[0],at[1]+(foe.ch.T.hover || 0)+foe.ch.T.height*.55,at[2]], shot=hero.wpn.combo[0].shot;
      // A bow is held above the mark for the fall, and ahead of it for its stride, as an archer would.
      if(shot.free)from[1]=p[1]+ch.T.height*.8;
      it.aim={from,dir:shot.free?shotVelocity(from,chest,shot.speed,shot.grav,foe.ch.vel):chest.map((v,i)=>v-from[i])};
      if(ready && d>4) {
        // Change firing angle between volleys. Sidestep towards the centre
        // at the perimeter; retreat only while the enemy is closing.
        if(cb.time>=strafeAt){strafe=-strafe;strafeAt=cb.time+1.35;}
        const back=d<8?.74:d>15?-.48:0;
        const x=Math.cos(yaw)*strafe-Math.sin(yaw)*back, z=-Math.sin(yaw)*strafe-Math.cos(yaw)*back;
        const goal=[p[0]+x*2,p[1],p[2]+z*2];
        if(distance(center,goal)<limit && Math.abs(goal[1]-post[1])<4)it.move=toward(goal);
        else it.move=toward(post);
      }
    }
    if(hero.wpn.aim) {
      // Raised as long as there is something in sight; drawn to the full, then let go.
      it.guard=ready || a?.kind==='aim' && d<=reach;
      it.attack=ready && a?.kind==='aim' && a.t>=cb.C.aimRaise && hero.reloadT<=0 && !((a.draw || 0)>=(hero.wpn.draw || .01));
      it.attackPressed=it.attack && !a.draw;
    }else if(ready && hero.freeze<=0 && hero.reloadT<=0 && (!a || a.kind==='parried')) {
      // Three light blows and the turn: light ones alone never break a footing. Thrown off by a shield, the turn at once.
      const turn=turning(level,hero.wpn) && hero.turnT>0 && hero.string.n && (a || hero.string.n>=3 && hero.embers>0);
      if(turn)it.guard=it.guardPressed=true;
      else if(!a)it.attack=it.attackPressed=true;
    }
    return it;
  }
  return {reset,step,get target(){return foe;}};
}
