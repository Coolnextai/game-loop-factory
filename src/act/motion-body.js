// A fixed-step pose in metres. Both the renderer and the combat queries consume
// this result. Never interpolate a pair of independently moving blade endpoints.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { blend, copyPose, newPose, sample } from './clips.js';
import { motionClip } from './motion.js';
import { weaponLook, looksOf, LOOKS } from './looks.js';
import { bladeEnds } from './blade-track.js';
import { GRIP } from './rig.js';
import { ENTRY } from './anim/entry.js';

const skeletons = new WeakMap();
const vec = (x=0,y=0,z=0) => new Vector3(x,y,z);
const quat = () => new Quaternion();
const UP = vec(0,1,0);
const to = (a,b) => b.clone().sub(a);
const unit = (a,b) => to(a,b).normalize();
const tipSpeed = 22, angularSpeed = 16; // m/s at the point and radians/s at the wrist

function skeleton(take) {
  if (!skeletons.has(take)) {
    // Previously published clips carry only the ordered names.
    const bind=take.bind ?? ENTRY.bind;
    if (take.bones.length!==ENTRY.bones.length || take.bones.some((name,i)=>name!==ENTRY.bones[i])) throw Error('动作与当前角色骨骼不兼容');
    const bones = take.bones.map((name,i) => ({name, parent:bind[i][0], t:vec().fromArray(bind[i],1)}));
    skeletons.set(take,{bones, clip:motionClip(take,bones)});
  }
  return skeletons.get(take);
}

function forward(bones, pose, ch) {
  const pos = [], rot = [], joints = {}, facing = quat().setFromAxisAngle(UP,ch.yaw);
  for (const [i,{name,parent,t}] of bones.entries()) {
    const parentQ = parent<0 ? facing : rot[parent];
    const offset = name==='pelvis' ? vec().fromArray(pose.p) : Array.isArray(t) ? vec().fromArray(t) : t.clone();
    pos[i] = offset.applyQuaternion(parentQ).add(parent<0 ? vec().fromArray(ch.feet) : pos[parent]);
    rot[i] = parentQ.clone().multiply(quat().fromArray(pose.q,i*4)).normalize();
    joints[name] = pos[i];
  }
  return {pos,rot,joints,forward:vec(0,0,1).applyQuaternion(facing)};
}

// Conservative samples down the trunk and limbs, including the off hand.
function body(j, arms=true) {
  const out=[];
  function link(a,b,r) {
    const n=Math.max(1,Math.ceil(a.distanceTo(b)/r));
    for(let i=0;i<=n;i++) out.push([a.clone().lerp(b,i/n),r]);
  }
  link(j.pelvis,j.spine_01,.205);
  link(j.spine_01,j.spine_02,.205);
  link(j.spine_02,j.neck_01,.225);
  link(j.Head,j.Head.clone().addScaledVector(unit(j.neck_01,j.Head),.17),.205);
  for(const side of ['l','r']) {
    link(j['thigh_'+side],j['calf_'+side],.11);
    link(j['calf_'+side],j['foot_'+side],.10);
    if (arms) link(j['upperarm_'+side],j['lowerarm_'+side],.085);
    else {
      const heel=j['foot_'+side], ball=j['ball_'+side];
      link(heel,ball.clone().addScaledVector(unit(heel,ball),.075),.11);
    }
  }
  if (arms) link(j.lowerarm_l,j.hand_l,.08);
  return out;
}

function clear(phys, a, b, radius) {
  if (!phys) return true; // the standalone pose viewer has no physics world
  const ray=to(a,b), length=ray.length();
  return length < 1e-5 || phys.sweepBall(a.toArray(),ray.normalize().toArray(),length,radius) >= length-1e-5;
}

// A socket's origin is the centre of the fist, offset from the wrist.
// Weapon +Y is hand +Z. Keep the two grips fixed on the same rigid shaft
// and adjust the whole object to stay in both arms' reach.
const palm = (frame,i) => vec(0,GRIP.along,0).applyQuaternion(frame.rot[i]).add(frame.pos[i]);
const across = (v,axis) => v.addScaledVector(axis,-v.dot(axis));
const basis = (y,z) => quat().setFromRotationMatrix(new Matrix4().makeBasis(vec().crossVectors(y,z),y,z));
const along = (a,b,p) => {
  const d=to(a,b);
  return a.clone().addScaledVector(d,Math.min(1,Math.max(0,to(a,p).dot(d)/(d.lengthSq()||1))));
};

function armChain(bones,frame,side,prev) {
  const names=['upperarm','lowerarm','hand'].map(s=>s+'_'+side);
  const [u,l,h]=names.map(name=>bones.findIndex(b=>b.name===name));
  const [shoulder,elbow,wrist]=names.map(n=>frame.joints[n]);
  const a=shoulder.distanceTo(elbow), b=elbow.distanceTo(wrist);
  const pole=to(shoulder,elbow).addScaledVector(UP,-.12);
  const last=prev?.points[names[1]];
  if(last) pole.lerp(to(shoulder,vec(...last)),.7);
  function target(at,axis) {
    const y=across(to(shoulder,at),axis);
    if(y.lengthSq()<.0001) across(y.copy(pole),axis);
    y.normalize();
    return {y,hand:at.clone().addScaledVector(y,-GRIP.along)};
  }
  // Analytic two-link IK. Keep segment lengths and the anatomical bend
  // plane. Only write local rotations once the complete pair is feasible.
  function solve(at,axis) {
    const {y,hand}=target(at,axis);
    let joint;
    for(let pass=0;pass<3;pass++) {
      const d=hand.distanceTo(shoulder);
      if(d>=a+b || d<=Math.abs(a-b)+.001 || y.lengthSq()<.99) return;
      const dir=unit(shoulder,hand), bend=across(pole.clone(),dir);
      if(bend.lengthSq()<1e-6) across(bend.copy(axis),dir);
      const t=(a*a-b*b+d*d)/(2*d);
      joint=shoulder.clone().addScaledVector(dir,t).addScaledVector(bend.normalize(),Math.sqrt(Math.max(0,a*a-t*t)));
      // Wrap the palm around the shaft with the wrist behind it. Near
      // full extension the permissible wrist rotation becomes very small.
      if(pass===2) break;
      const next=across(to(joint,at),axis).normalize();
      if(at.clone().addScaledVector(next,-GRIP.along).distanceTo(shoulder)>=a+b-.001) break;
      y.copy(next);
      hand.copy(at).addScaledVector(y,-GRIP.along);
    }
    const upper=quat().setFromUnitVectors(unit(shoulder,elbow),unit(shoulder,joint)).multiply(frame.rot[u]);
    const forearm=unit(joint,hand);
    if(forearm.dot(y)<.15) return;
    // Rotate the forearm with the grip rather than leaving its old twist.
    const lower=basis(forearm,across(axis.clone(),forearm).normalize());
    const rotation=basis(y,axis);
    return {shoulder,joint,hand,y,rotation,write(pose){
      frame.rot[bones[u].parent].clone().invert().multiply(upper).toArray(pose.q,u*4);
      upper.clone().invert().multiply(lower).toArray(pose.q,l*4);
      lower.clone().invert().multiply(rotation).toArray(pose.q,h*4);
    }};
  }
  return {shoulder,h,reach:a+b-.006,target,solve};
}

// The clip supplies weight transfer, footwork and hand height. A requested
// axis can also turn the shoulders so the arms needn't cross the chest.
function directTorso(bones,pose,ch,aim,grip2) {
  const frame=forward(bones,pose,ch), {upperarm_l:l,upperarm_r:r}=frame.joints;
  const delta=aim.clone().applyAxisAngle(UP,-ch.yaw);
  const horizontal=Math.hypot(delta.x,delta.z);
  const yaw=Math.atan2(delta.x,delta.z);
  const desired=Math.max(-1.75,Math.min(1.4,(yaw-(grip2 ? Math.sign(grip2)*.93 : -.22))*horizontal));
  const across=to(r,l).applyAxisAngle(UP,-ch.yaw);
  const twist=desired-Math.atan2(-across.z,across.x);
  const i=bones.findIndex(b=>b.name==='spine_01');
  const up=UP.clone().applyQuaternion(frame.rot[bones[i].parent].clone().invert());
  quat().setFromAxisAngle(up,twist).multiply(quat().fromArray(pose.q,4*i)).toArray(pose.q,4*i);
}

function fitArms(frame,bones,pose,look,prev,dt,phys,guide=frame) {
  const {grip2=0,parts,edge,radius=.045}=look;
  const right=armChain(bones,frame,'r',prev), left=armChain(bones,frame,'l',prev);
  const arms=grip2 ? [right,left] : [right];
  const a=palm(guide,right.h), b=palm(guide,left.h);
  const raw=guide.aim?.clone() ?? unit(a,b).multiplyScalar(Math.sign(grip2)), centre=a.clone().lerp(b,.5);
  const acrossBody=unit(right.shoulder,left.shoulder);
  const ahead=vec().crossVectors(acrossBody,unit(frame.joints.pelvis,frame.joints.neck_01)).normalize();
  if(guide.aim) {
    const y=centre.y;
    centre.copy(right.shoulder).lerp(left.shoulder,grip2 ? .5 : 0).addScaledVector(ahead,grip2 ? .47 : .52);
    centre.y=y;
  }
  if (!raw.lengthSq()) raw.copy(acrossBody);
  const self=body(frame.joints,false);
  if(!grip2) {
    const {upperarm_l:s,lowerarm_l:e,hand_l:w}=frame.joints;
    const fingers=w.clone().lerp(palm(frame,left.h),2);
    if(!clear(phys,frame.joints.spine_03,s,.085) || !clear(phys,s,e,.09) ||
       !clear(phys,e,w,.085) || !clear(phys,w,fingers,.065)) return;
    for (const p of [s,e,w,palm(frame,left.h),s.clone().lerp(e,.5),e.clone().lerp(w,.5)]) self.push([p,.09]);
  }
  const old=prev?.axis, maxStep=(guide.aim ? 27 : tipSpeed)*dt;
  const rear=Math.min(0,...parts.map(p=>p.at[1]-p.size[1]/2));
  const front=Math.max(grip2,...parts.map(p=>p.at[1]+p.size[1]/2));
  const span=Math.max(-rear,front);
  const angle=Math.min(angularSpeed*dt,maxStep/Math.max(span,.1));
  const last=prev?.origin;
  // Aim the offset edge along the swing's tangent, never at a target.
  const lateral=edge[0][0]+edge[1][0], depth=edge[0][2]+edge[1][2];
  function attempt(axis,origin) {
    // Alternate projections onto each arm's reach sphere and the outside
    // of the torso. Move both grips together, never slide a hand on the pole.
    const second=()=>origin.clone().addScaledVector(axis,grip2);
    for(let n=0;n<6;n++) {
      for(const arm of arms) {
        const {hand}=arm.target(arm===right ? origin : second(),axis);
        const d=hand.distanceTo(arm.shoulder);
        if(d>arm.reach) origin.addScaledVector(unit(hand,arm.shoulder),d-arm.reach);
      }
      const start=origin.clone().addScaledVector(axis,rear), end=origin.clone().addScaledVector(axis,front);
      let moved=false;
      for(const [p,r] of self) {
        const away=to(p,along(start,end,p)), d=away.length();
        if(d>=r+.054) continue;
        if(away.dot(ahead)<.025) across(away.copy(ahead),axis);
        away.normalize().multiplyScalar(r+.055-d);
        origin.add(away);
        start.add(away); end.add(away);
        moved=true;
      }
      if(!moved) break;
    }
    const r=right.solve(origin,axis), l=grip2 && left.solve(second(),axis);
    if(!r || grip2 && !l) return;
    const fitted=l ? [r,l] : [r];
    const x=vec().crossVectors(r.y,axis), z=r.y.clone().negate();
    let roll=0;
    if(Math.hypot(lateral,depth)>1e-5) {
      const cutting=guide.plane ? vec().crossVectors(guide.plane,axis) : frame.forward;
      const desired=Math.atan2(depth,lateral)-Math.atan2(cutting.dot(z),cutting.dot(x));
      const diff=desired-(prev?.roll ?? desired), cap=dt*angularSpeed;
      roll=(prev?.roll ?? desired)+Math.max(-cap,Math.min(cap,Math.atan2(Math.sin(diff),Math.cos(diff))));
      x.applyAxisAngle(axis,roll); z.applyAxisAngle(axis,roll);
    }
    const point=([i,j,k])=>origin.clone().addScaledVector(x,i).addScaledVector(axis,j).addScaledVector(z,k);
    const [base,tip]=edge.map(point);
    if(prev && tip.distanceTo(vec(...prev.points.tip))>maxStep+.0001) return;
    const ends=[];
    for(const {size,at} of parts) {
      const k=size.indexOf(Math.max(...size)), rad=Math.hypot(...size.filter((_,i)=>i!==k))*.5;
      const end=at.slice();
      end[k]-=size[k]/2;
      const p=point(end);
      end[k]+=size[k];
      const q=point(end);
      for(const [c,w] of self) if(along(p,q,c).distanceToSquared(c)<(rad+w)**2) return;
      for(const arm of fitted) {
        for(const v of [arm.shoulder,arm.joint,arm.shoulder.clone().lerp(arm.joint,.5),arm.joint.clone().lerp(arm.hand,.6)]) {
          if(along(p,q,v).distanceToSquared(v)<(rad+.085)**2) return;
        }
      }
      if(!clear(phys,p,q,rad) || !clear(phys,q,p,rad)) return;
      for(const v of [p,q]) {
        const prior=prev?.ends?.[ends.length];
        if(prior && (prior.distanceTo(v)>maxStep+.0001 || !clear(phys,prior,v,rad))) return;
        ends.push(v);
      }
    }
    for(const arm of fitted) {
      if(!clear(phys,frame.joints.spine_03,arm.shoulder,.08) || !clear(phys,arm.shoulder,arm.joint,.08) ||
        !clear(phys,arm.joint,arm.hand,.075) || !clear(phys,arm.hand,arm.hand.clone().addScaledVector(arm.y,.15),.052)) return;
    }
    for(const arm of fitted) arm.write(pose);
    return {origin,axis,base,tip,ends,radius,roll};
  }
  const start=old || raw;
  const aim=old ? old.clone().applyQuaternion(quat().rotateTowards(quat().setFromUnitVectors(old,raw),angle)) : raw;
  const target=centre.clone().addScaledVector(aim,-grip2/2);
  if(last) target.sub(last).clampLength(0,maxStep*.55).add(last);
  function advance(t) {
    const axis=start.clone().lerp(aim,t).normalize();
    const origin=last ? last.clone().lerp(target,t) : target.clone();
    const fitted=attempt(axis,origin.clone());
    if(fitted || !guide.aim || t<.8) return fitted;
    for(const v of [ahead,UP,acrossBody]) for(const d of [.045,-.045,.09,-.09]) {
      const adjusted=attempt(axis,origin.clone().addScaledVector(v,d));
      if(adjusted) return adjusted;
    }
  }
  for(const t of old ? [1,.8,.6,.4,.2,0] : [1]) {
    const fitted=advance(t);
    if(fitted) return fitted;
  }
  // A shaft braced against an obstacle may need to withdraw before
  // rotating. Keep its old orientation and try a short two-hand retreat.
  if(last && guide===frame) {
    for(const d of [ahead,old,UP,acrossBody]) {
      for(const shift of [-.025,.025,-.075,.075,-.14,.14]) {
        const fitted=attempt(old,last.clone().addScaledVector(d,shift));
        if(fitted) return fitted;
      }
    }
  }
  // Try nearby directions when the front or rear end hits scenery.
  const tangent=across((Math.abs(start.y)<.9 ? UP : ahead).clone(),start).normalize();
  const side=vec().crossVectors(start,tangent);
  for(const theta of (old ? [angle*.5,angle] : [.32,.7,1.1,1.6,2.2,2.8])) {
    for(let i=0;i<12;i++) {
      const phi=i*Math.PI/6;
      const axis=start.clone().multiplyScalar(Math.cos(theta)).addScaledVector(tangent,Math.sin(theta)*Math.cos(phi))
        .addScaledVector(side,Math.sin(theta)*Math.sin(phi));
      const origin=last ? last.clone() : centre.clone().addScaledVector(axis,-grip2/2);
      const fitted=attempt(axis,origin) || (last && guide===frame &&
        attempt(axis,last.clone().addScaledVector(ahead,-Math.min(.08,maxStep*.35))));
      if(fitted) return fitted;
    }
  }
}

// Refit the soles AFTER limiting joint rotations. Otherwise a dropping
// pelvis can outrun the knees and push toes through the physical floor.
function support(frame, bones, pose, ch, phys) {
  let low=Infinity;
  const soles=[];
  for(const {name,corners} of ENTRY.soles) {
    const i=bones.findIndex(b=>b.name===name);
    for(const p of corners) {
      const point=vec(...p).applyQuaternion(frame.rot[i]).add(frame.pos[i]);
      soles.push(point);
      low=Math.min(low,point.y);
    }
  }
  const [x,y,z]=ch.feet;
  const floor=ch.grounded ? phys.ray([x,y+.1,z],[0,-1,0],.15,ch.collider) : null;
  const dy=Math.max(y,floor?.point[1] ?? y)-low+.004;
  for(const p of frame.pos) p.y+=dy;
  const shift=vec(0,dy,0).applyQuaternion(frame.rot[0].clone().invert());
  shift.add(vec().fromArray(pose.p)).toArray(pose.p);
  return soles.map(p=>{p.y+=dy;return p;});
}

function armsClear(phys,j) {
  for(const side of ['l','r']) {
    const arm=j['upperarm_'+side], elbow=j['lowerarm_'+side], hand=j['hand_'+side];
    if(!clear(phys,j.spine_03,arm,.08) || !clear(phys,arm,elbow,.08) ||
      !clear(phys,elbow,hand,.075)) return false;
  }
  return true;
}

// The character cylinder can stop while the previous stride still projects
// past it. Refit the soles, then retract the residual lean from nearby walls.
function settle(bones,pose,ch,phys,hands=false) {
  const frame=forward(bones,pose,ch);
  const feet=support(frame,bones,pose,ch,phys);
  if(!phys) return frame;
  const [x,y,z]=ch.feet, offset=vec();
  function limit(p,r) {
    const dir=vec(p.x+offset.x-x,0,p.z+offset.z-z), distance=dir.length();
    if(distance+r<.29 || distance<1e-5) return;
    const start=[x,Math.max(y+r+.01,p.y),z];
    const free=phys.sweepBall(start,dir.normalize().toArray(),distance,r);
    if(free<distance) offset.addScaledVector(dir,free-distance-.003);
  }
  for(const p of feet) limit(p,.012);
  for(const [p,r] of body(frame.joints,false)) limit(p,r);
  if(hands) for(const side of ['l','r']) {
    const idx=bones.findIndex(b=>b.name==='hand_'+side);
    limit(frame.pos[idx],.09);
    limit(frame.pos[idx].clone().lerp(palm(frame,idx),2),.07);
  }
  if(offset.lengthSq()>0) {
    for(const p of frame.pos) p.add(offset);
    offset.applyQuaternion(frame.rot[0].clone().invert()).add(vec(...pose.p)).toArray(pose.p);
  }
  return frame;
}

// Keep the weapon out of scenery while blending back to locomotion. This
// operates on the final pose, since a resting hand has no active hit region.
export function fitRestGrip(pose, lib, rig, {phys,pos=[0,0,0],yaw=0}, dt, last, solved=false, recovering=false) {
  const idx=lib.index.hand_r, edge=rig.edge;
  const ch={feet:pos,yaw,grounded:!!phys};
  if (rig.grip2) {
    const look={edge,grip2:rig.grip2,parts:rig.heldParts,radius:rig.heldRadius};
    const prev=last?.edge===edge ? last : null;
    if (solved) {
      const frame=forward(lib.bones,pose,ch);
      const origin=palm(frame,idx), axis=vec(0,0,1).applyQuaternion(frame.rot[idx]);
      const roll=solved.roll ?? 0;
      const {x,y,z}=vec(...edge[1]).applyAxisAngle(UP,roll);
      const tip=vec(x,GRIP.along-z,y).applyQuaternion(frame.rot[idx]).add(frame.pos[idx]);
      return {edge,origin,axis,roll,pose:copyPose(newPose(lib.B),pose),points:{tip:tip.toArray()}};
    }
    const want=copyPose(newPose(lib.B),pose);
    for(const step of prev ? [1,.5,.2,0] : [1]) {
      if(prev) blend(pose,prev.pose,want,step);
      const frame=settle(lib.bones,pose,ch,phys);
      const grip=fitArms(frame,lib.bones,pose,look,prev,dt,phys);
      if(grip) return {...grip,edge,pose:copyPose(want,pose),points:{tip:grip.tip.toArray()}};
    }
    // A rapid turn or an abrupt change in ground height can make even
    // the previous pose unreachable in world space. Reacquire the grip.
    const frame=settle(lib.bones,copyPose(pose,want),ch,phys);
    const grip=fitArms(frame,lib.bones,pose,look,null,dt,phys);
    return grip ? {...grip,edge,pose:copyPose(want,pose),points:{tip:grip.tip.toArray()}} : null;
  }
  const frame=recovering || (rig.heldLook?.boundMoves && phys) ? settle(lib.bones,pose,ch,phys,true) : forward(lib.bones,pose,ch);
  const hand=frame.joints.hand_r;
  const tip=vec(0,GRIP.along,edge[1][1]).applyQuaternion(frame.rot[idx]).add(hand);
  if (!recovering && !last && clear(phys,hand,tip,.05)) return null;
  const solve=prev=>constrainedGrip(frame,idx,edge,prev,dt,phys,rig.heldParts || LOOKS.blade.parts,rig.heldRadius);
  const grip=solve(last) || (last && solve(null));
  if (!grip) return null;
  frame.rot[lib.bones[idx].parent].clone().invert().multiply(grip.rotation).toArray(pose.q,idx*4);
  if (grip.tip.distanceTo(tip)<.015) return null;
  return {axis:grip.axis,points:{tip:grip.tip.toArray()}};
}

function constrainedGrip({joints:j,rot}, idx, edge, prev, dt, phys, parts, radius=.045) {
  const wrist=j.hand_r, arm=unit(j.lowerarm_r,wrist), self=body(j);
  // A free hand can cross the blade even when the wrist clears it.
  const palmDir=vec(0,1,0).applyQuaternion(rot[ENTRY.bones.indexOf('hand_l')]);
  for (const t of [.05,.1,.15]) self.push([j.hand_l.clone().addScaledVector(palmDir,t),.058]);
  const raw=vec(0,0,1).applyQuaternion(rot[idx]);
  const old=prev?.axis, last=prev?.points.tip;
  const allowed=angularSpeed*dt, move=tipSpeed*dt;
  const forward=vec(0,0,1);
  function poseFor(z) {
    const dot=z.dot(arm);
    if(dot < -.53 || dot > .94) return null;
    if(old && z.dot(old)<Math.cos(allowed)-1e-6) return null;
    const y=arm.clone().addScaledVector(z,-dot).normalize(), x=vec().crossVectors(y,z);
    const hilt=wrist.clone().addScaledVector(y,GRIP.along);
    const pommel=hilt.clone().addScaledVector(z,-.08);
    const point=([a,b,c])=>hilt.clone().addScaledVector(z,b).addScaledVector(x,a).addScaledVector(y,-c);
    const base=point(edge[0]), tip=point(edge[1]);
    if(last && tip.distanceToSquared(vec().fromArray(last))>move*move) return null;
    const blade=unit(base,tip), len=base.distanceTo(tip);
    for(const [p,r] of self) {
      if (p.distanceToSquared(base)<(r+.085)**2) return null;
      if (p.distanceToSquared(hilt)<(r+.03)**2) return null;
      if (p.distanceToSquared(pommel)<(r+.03)**2) return null;
      const offset=to(base,p), u=Math.max(0,Math.min(len,offset.dot(blade)));
      if(offset.addScaledVector(blade,-u).lengthSq()<(r+radius)**2) return null;
    }
    if(!clear(phys,wrist,hilt,.03) || (last && !clear(phys,vec().fromArray(last),tip,radius))) return null;
    // Sweep each solid along its long axis. The pommel behind the hand
    // and the crossguard can reach a wall even if the tip points away.
    for(const {at,size} of parts) {
      const i=size.indexOf(Math.max(...size));
      const end=at.slice();
      const r=Math.hypot(...size.filter((_,k)=>k!==i))/2;
      for(const sign of [-1,1]) {
        end[i]=at[i]+sign*size[i]/2;
        if(!clear(phys,hilt,point(end),r))return null;
      }
    }
    return {axis:z,base,tip,rotation:quat().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z))};
  }
  // Project towards the raw pose on the unit sphere. When the path is
  // obstructed, seek the closest feasible rotation around the current axis.
  const center=old || raw;
  const tangent=raw.clone().addScaledVector(center,-raw.dot(center));
  if(tangent.lengthSq()<1e-8) tangent.crossVectors(center,Math.abs(center.y)<.95?UP:forward);
  tangent.normalize();
  const normal=vec().crossVectors(center,tangent);
  function candidate(theta,phi=0) {
    const s=Math.sin(theta);
    return center.clone().multiplyScalar(Math.cos(theta))
      .addScaledVector(tangent,s*Math.cos(phi)).addScaledVector(normal,s*Math.sin(phi));
  }
  const angle=old ? Math.min(allowed,old.angleTo(raw)) : 0;
  const best=poseFor(candidate(angle));
  if(best) return best;
  if(old) {
    for(let n=7;n>=0;n--) {
      const g=poseFor(candidate(angle*n/8));
      if(g) return g;
    }
  }
  // In a narrow gap, missing the small feasible turn between two samples
  // forces a discontinuous reset. Search the prior wrist's cone more finely.
  const samples=old ? 32 : 20;
  for(const theta of (old ? [allowed*.25,allowed*.5,allowed*.75,allowed] : [.2,.45,.75,1.05,1.4,1.8,2.3,2.8,Math.PI])) {
    for(let i=0;i<samples;i++) {
      const g=poseFor(candidate(theta,(i%2?1:-1)*Math.ceil(i/2)*2*Math.PI/samples));
      if(g) return g;
    }
  }
  return null;
}

export function solveHeldMotion(take,time,ch,phys,weapon,prev,dt,_fighters=[],ready=false,equipped,direction) {
  const {bones,clip}=skeleton(take), pose=sample(clip,time,newPose(bones.length));
  const idx=take.bones.indexOf('hand_r');
  const look=equipped ?? weaponLook(weapon,looksOf(phys.level.looks));
  const edge=look?.socket==='hand' && (look.edge ?? bladeEnds(look.parts));
  const pair=edge && (look.grip2 || direction) ? {...look,edge} : null;
  const aim=direction && vec(...direction.axis);
  if(aim && pair) directTorso(bones,pose,ch,aim,look.grip2);
  const guide=pair && forward(bones,pose,ch);
  if(aim && guide) {
    guide.aim=aim;
    const plane=vec().crossVectors(vec(...direction.start),vec(...direction.end));
    if(plane.lengthSq()>.0001)guide.plane=plane.normalize();
  }
  const elapsed=prev?.take===take ? prev.elapsed+dt : dt;
  // Ease into a new direction instead of spending the entire speed budget
  // on the first step, including the transition from a prior swing.
  const step=aim ? dt*Math.min(1,elapsed/.1) : dt;
  if (!prev && pair?.grip2) {
    const source=ready ? ENTRY.ready : ENTRY.idle;
    const start={q:source.q.slice(),p:source.p.slice()};
    const grip=fitArms(forward(bones,start,ch),bones,start,pair,null,dt,phys);
    if (grip) prev={...grip,pose:start,points:{tip:grip.tip.toArray()}};
  } else if (!prev && edge) {
    const pose=ready ? ENTRY.ready : ENTRY.idle;
    const {rot,pos}=forward(bones,pose,ch);
    const axis=vec(0,0,1).applyQuaternion(rot[idx]);
    const [x,y,z]=edge[1];
    const tip=vec(x,GRIP.along-z,y).applyQuaternion(rot[idx]).add(pos[idx]);
    if (clear(phys,pos[idx],tip,.045)) prev={pose,axis,origin:vec(0,GRIP.along,0).applyQuaternion(rot[idx]).add(pos[idx]),points:{tip:tip.toArray()}};
  }
  // Actors are damage targets, never solid pose constraints. The world
  // sweeps still block terrain. Combat handles guards and parries.
  const original=pose.q.slice(), pelvis=pose.p.slice();
  let frame,grip,valid=false;
  // If the wrist itself would be behind the wall, shorten the attempted
  // joint motion instead of lengthening, clipping or teleporting the blade.
  for(const fraction of prev ? [1,.5,.2,0] : [1]) {
    if(prev) {
      for (let j=0;j<3;j++) pose.p[j]=prev.pose.p[j]+(pelvis[j]-prev.pose.p[j])*fraction;
      for(let i=0;i<bones.length;i++) {
        const k=4*i, next=quat().fromArray(original,k), from=quat().fromArray(prev.pose.q,k);
        const cap=step*(bones[i].name.startsWith('hand')?angularSpeed:14);
        from.rotateTowards(next,Math.min(from.angleTo(next),cap)*fraction).normalize().toArray(pose.q,k);
      }
    }
    frame=forward(bones,pose,ch);
    const soles=support(frame,bones,pose,ch,phys);
    if(soles.some(p=>{
      const [x,,z]=ch.feet;
      if (Math.hypot(p.x-x,p.z-z)<ch.T.radius) return false;
      const dir=vec(p.x-x,0,p.z-z);
      return phys.ray([x,p.y,z],dir.clone().normalize().toArray(),dir.length(),ch.collider);
    })) continue;
    if(pair) {
      grip=fitArms(frame,bones,pose,pair,prev,step,phys,guide);
      if(!grip) continue;
      frame=forward(bones,pose,ch);
      valid=true;
      break;
    }
    if(!armsClear(phys,frame.joints)) continue;
    valid=true;
    if(!edge) break;
    if(!clear(phys,frame.joints.spine_03,frame.joints.hand_r,.055))continue;
    grip=constrainedGrip(frame,idx,edge,prev,step,phys,look.parts,look.radius);
    if(grip) break;
  }
  if(!valid || edge && !grip) {
    // No admissible continuation. The caller must interrupt the strike.
    return {pose,blocked:true,points:{}};
  }
  if(grip) {
    if(!pair) frame.rot[bones[idx].parent].clone().invert().multiply(grip.rotation).toArray(pose.q,idx*4);
    frame.joints.grip=grip.base;
    frame.joints.tip=grip.tip;
  }
  if(pair) pose.roll=grip.roll;
  return {pose,axis:grip?.axis,origin:grip?.origin,ends:grip?.ends,roll:grip?.roll,take,elapsed,radius:look?.radius ?? .045,
    points:Object.fromEntries(Object.entries(frame.joints).map(([k,p])=>[k,p.toArray()]))};
}
