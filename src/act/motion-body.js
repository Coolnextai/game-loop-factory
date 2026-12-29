// A fixed-step pose in metres. Both the renderer and the combat queries consume
// this result. Never interpolate a pair of independently moving blade endpoints.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { newPose, sample } from './clips.js';
import { motionClip, sweptContact } from './motion.js';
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
    rot[i] = parentQ.clone().multiply(quat().fromArray(pose.q,i*4));
    joints[name] = pos[i];
  }
  return {pos,rot,joints};
}

// Conservative samples down the trunk and limbs, including the off hand.
function body(j) {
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
    link(j['upperarm_'+side],j['lowerarm_'+side],.085);
  }
  link(j.lowerarm_l,j.hand_l,.08);
  return out;
}

function clear(phys, a, b, radius) {
  const ray=to(a,b), length=ray.length();
  return length < 1e-5 || phys.sweepBall(a.toArray(),ray.normalize().toArray(),length,radius) >= length-1e-5;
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

// Keep the weapon out of scenery while blending back to locomotion. This
// operates on the final pose, since a resting hand has no active hit region.
export function fitRestGrip(pose, lib, rig, {phys,pos,yaw}, dt, last) {
  const idx=lib.index.hand_r, edge=rig.edge;
  const frame=forward(lib.bones,pose,{feet:pos,yaw});
  const hand=frame.joints.hand_r;
  const tip=vec(0,GRIP.along,edge[1][1]).applyQuaternion(frame.rot[idx]).add(hand);
  if (!last && clear(phys,hand,tip,.05)) return null;
  const solve=prev=>constrainedGrip(frame,idx,edge,prev,dt,phys,[],rig.heldParts || LOOKS.blade.parts);
  const grip=solve(last) || (last && solve(null));
  if (!grip) return null;
  frame.rot[lib.bones[idx].parent].clone().invert().multiply(grip.rotation).toArray(pose.q,idx*4);
  if (grip.tip.distanceTo(tip)<.015) return null;
  return {axis:grip.axis,points:{tip:grip.tip.toArray()}};
}

function constrainedGrip({joints:j,rot}, idx, edge, prev, dt, phys, targets, parts) {
  const wrist=j.hand_r, arm=unit(j.lowerarm_r,wrist), self=body(j);
  const raw=vec(0,0,1).applyQuaternion(rot[idx]);
  const old=prev?.axis, last=prev?.points.tip;
  const radius=.045;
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
    const segment=[base.toArray(),tip.toArray()];
    for(const b of targets) {
      if(sweptContact(segment,null,.005,b.feet,b.T)) return null;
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
  for(const theta of (old ? [allowed*.5,allowed] : [.2,.45,.75,1.05,1.4,1.8,2.3,2.8,Math.PI])) {
    for(let i=0;i<20;i++) {
      const g=poseFor(candidate(theta,(i%2?1:-1)*Math.ceil(i/2)*Math.PI/10));
      if(g) return g;
    }
  }
  return null;
}

export function solveHeldMotion(take,time,ch,phys,weapon,prev,dt,fighters=[],ready=false) {
  const {bones,clip}=skeleton(take), pose=sample(clip,time,newPose(bones.length));
  const idx=take.bones.indexOf('hand_r');
  const look=weaponLook(weapon,looksOf(phys.level.looks));
  const edge=look?.socket==='hand' && bladeEnds(look.parts);
  if (!prev && edge) {
    const pose=ready ? ENTRY.ready : ENTRY.idle;
    const {rot,pos}=forward(bones,pose,ch);
    const axis=vec(0,0,1).applyQuaternion(rot[idx]);
    const tip=vec(0,GRIP.along,edge[1][1]).applyQuaternion(rot[idx]).add(pos[idx]);
    if (clear(phys,pos[idx],tip,.045)) prev={pose,axis,points:{tip:tip.toArray()}};
  }
  const targets=fighters.filter(f=>!f.gone && f.ch!==ch && f.hp>0 && f.ch.collider.isEnabled() &&
    Math.hypot(f.ch.feet[0]-ch.feet[0],f.ch.feet[2]-ch.feet[2])<3+(edge?.[1]?.[1]||0)).map(f=>f.ch);
  const original=pose.q.slice(), pelvis=pose.p.slice();
  let frame,grip,valid=false;
  // If the wrist itself would be behind the wall, shorten the attempted
  // joint motion instead of lengthening, clipping or teleporting the blade.
  for(const fraction of prev ? [1,.5,.2,0] : [1]) {
    if(prev) {
      for (let j=0;j<3;j++) pose.p[j]=prev.pose.p[j]+(pelvis[j]-prev.pose.p[j])*fraction;
      for(let i=0;i<bones.length;i++) {
        const k=4*i, next=quat().fromArray(original,k), from=quat().fromArray(prev.pose.q,k);
        const cap=dt*(bones[i].name.startsWith('hand')?angularSpeed:14);
        from.rotateTowards(next,Math.min(from.angleTo(next),cap)*fraction).toArray(pose.q,k);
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
    if(!armsClear(phys,frame.joints)) continue;
    valid=true;
    if(!edge) break;
    if(!clear(phys,frame.joints.spine_03,frame.joints.hand_r,.055))continue;
    grip=constrainedGrip(frame,idx,edge,prev,dt,phys,targets,look.parts);
    if(grip) break;
  }
  if(!valid || edge && !grip) {
    // No admissible continuation. The caller must interrupt the strike.
    return {pose,blocked:true,points:{}};
  }
  if(grip) {
    frame.rot[bones[idx].parent].clone().invert().multiply(grip.rotation).toArray(pose.q,idx*4);
    frame.joints.grip=grip.base;
    frame.joints.tip=grip.tip;
  }
  return {pose,axis:grip?.axis,radius:.045,points:Object.fromEntries(Object.entries(frame.joints).map(([k,p])=>[k,p.toArray()]))};
}
