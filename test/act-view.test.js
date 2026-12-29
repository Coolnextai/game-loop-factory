// The view as a part (camera.js PART, SU.20): a game picks the third person or the first. In the first the eye is
// in the hero's head, the body is not drawn (tooClose), and the body faces where the eye looks at full speed —
// so a blow goes where the crosshair is, whichever way the feet go.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { createFollowCamera, CAMERA, PART } from '../src/act/camera.js';
import { damp, dampAngle, frameCamera } from '../src/act/camera-math.js';
import { bindAvatar, createAvatar } from '../src/act/avatar.js';
import { makeScene, run } from '../src/act/sim.js';
import { createPhysics } from '../src/act/physics.js';
import { buildLevel } from '../src/act/level.js';
import { createCharacter } from '../src/act/controller.js';
import { stageOf } from '../src/act/stage.js';

await R.init();
const flat = { name: 'flat', spawn: [0, 0, 0], spawnYaw: 0, pieces: [{ kind: 'box', at: [0, -0.5, 0], size: [80, 1, 80] }] };

test('a custom camera can attach to a moving body without the default controller or world', () => {
  for (const attach of [bindAvatar, createAvatar]) {
    const body = { feet: [2, 4, 6], yaw: .2, collider: 7 };
    const rig = attach(null, { body, makeCamera: (world, options) => ({
      world, options, reset(pose) { this.pose = pose; },
    }) });
    const left = rig.follow({ side: -1 });
    body.feet = [1, 0, 3];
    body.yaw = .4;
    const right = rig.follow({ side: 1, exclude: 8 });
    assert.equal(rig.body, body);
    assert.deepEqual(left.pose, { target: [2, 4, 6], yaw: .2 });
    assert.deepEqual(left.options, { side: -1, exclude: 7 });
    assert.deepEqual(right.pose, { target: [1, 0, 3], yaw: .4 });
    assert.deepEqual(right.options, { side: 1, exclude: 8 });
  }
});

test('camera damping is independent of frame subdivisions and takes the short arc in either direction', () => {
  for (const [step, start, goal] of [[damp, 6, 18], [dampAngle, 3, -3], [dampAngle, -3, 3]]) {
    assert.equal(step(start, goal, 7, 0), start);
    assert.equal(step(start, goal, 0, .3), start);
    const a = step(start, goal, 7, .1);
    assert.ok(Math.abs(step(a, goal, 7, .2) - step(start, goal, 7, .3)) < 1e-12);
    if (step === dampAngle) assert.ok(Math.abs(a) > Math.PI && Math.sign(a) === Math.sign(start));
  }
  for (const dir of [-1, 1]) {
    assert.equal(dampAngle(0, dir * Math.PI, 1, Math.log(2)), dir * Math.PI / 2);
  }
});

test('framing accepts any horizontal basis and leaves corrections and target ownership to the caller', () => {
  const anchor = Object.freeze([2, 0, 1]);
  const ride = { anchor, forward: [4, 0], eye: [2, 3, -6], aim: [0, 1, 2] };
  const wide = { pos: [-4, 3, 3], look: [4, 1, 1] };
  assert.deepEqual(frameCamera(ride), wide);
  assert.deepEqual(frameCamera({ ...ride, resolve(proposal) {
    assert.deepEqual(proposal, wide);
    return { pos: [0, 2, 1] };
  } }), { pos: [0, 2, 1], look: wide.look });
  const orbit = { anchor, forward: [0, -1], eye: [3, 4, -1] };
  assert.deepEqual(frameCamera({ ...orbit, resolve: () => ({ look: [1, 2, 3] }) }),
    { pos: [5, 4, 2], look: [1, 2, 3] });
  assert.deepEqual(frameCamera(orbit), { pos: [5, 4, 2], look: anchor });
  assert.deepEqual(frameCamera(ride), wide);
  assert.throws(() => frameCamera({ ...ride, forward: [0, 0] }), RangeError);
});

test('a camera sharing a unit basis with a spatial query preserves the same coordinates', () => {
  const yaw = .2, forward = [Math.sin(yaw), Math.cos(yaw)];
  const shot = frameCamera({ anchor: [0, 0, 0], forward, eye: [0, 1, -1], aim: [0, 2, 1] });
  assert.deepEqual(shot.pos, [-forward[0], 1, -forward[1]]);
  assert.deepEqual(shot.look, [forward[0], 2, forward[1]]);
  const delta = Math.atan2(forward[0], forward[1]);
  assert.equal(dampAngle(0, yaw, 4, .25), damp(0, delta, 4, .25));
});

test('the camera preview uses the same view as the whole game without mutating the original', () => {
  for (const view of ['first', 'third']) {
    const draft = { ...flat, parts: { view } };
    const stage = stageOf('view', [draft]);
    assert.equal(stage.spec.parts.view, view);
    assert.equal(flat.parts, undefined);
  }
});

test('a close person stays beside the hero in the view without steering the approach', () => {
  const phys = createPhysics(R, buildLevel(flat));
  const target = [0, 0, 0];
  for (const [x, z] of [[0, 1], [1.15, -1.8], [-1.3, 2], [0, 3.3]]) {
    const lockAt = [x, 0, z];
    const cam = createFollowCamera(phys);
    cam.reset({target});
    for (let i = 0; i < 90; i++) cam.update(1/60, {target, lockAt, framePair:true});
    const [dx,,dz] = cam.aimRay().dir;
    const across = (-dz*x + dx*z) / Math.hypot(dx,dz);
    assert.ok(across > .7 && across <= 1.05, 'make room for both bodies on a narrow screen');
    const [mx,mz] = cam.toWorld([0,1]);
    assert.ok((mx*x + mz*z) / Math.hypot(x,z) > .999, 'forward still closes the distance');
    cam.reset({target,yaw:0});
    assert.deepEqual(cam.aimRay().dir[0],0);
  }
});

test('only third-person social focus separates bodies, and a combat lock stays centered', () => {
  const phys = createPhysics(R, buildLevel(flat));
  const target = [0,0,0], lockAt = [0,0,2];
  for (const first of [true,false]) {
    const cam = createFollowCamera(phys,{first});
    cam.reset({target});
    const step = (args) => cam.update(1/60,{target,lockAt,...args});
    for (let i = 0; i < 70; i++) step({framePair:true});
    const x = () => cam.aimRay().dir[0];
    if (first) assert.equal(x(),0);
    else assert.ok(x()>.3);
    step({});
    assert.equal(x(),0,'combat uses the sight line');
    step({framePair:true,aim:true});
    assert.equal(x(),0,'a raised weapon uses the sight line');
  }
});

test('the first person is a view a game can pick; the eye is at the head and looks where it is turned', () => {
  assert.equal(PART.pick.one.find((o) => o.id === 'first').ready, true);
  const phys = createPhysics(R, buildLevel(flat));
  const cam = createFollowCamera(phys, { first: true });
  cam.reset({ target: [0, 0, 0], yaw: 0 });
  assert.equal(cam.pitch, 0, 'it starts looking ahead, not down');
  let c;
  for (let i = 0; i < 60; i++) c = cam.update(1 / 60, { target: [0, 0, 0], look: [i < 30 ? Math.PI / 60 : 0, 0] });
  assert.ok(c.tooClose, 'the body is not drawn');
  assert.ok(Math.abs(c.pos[1] - (CAMERA.height + CAMERA.eye)) < 1e-6, 'the eye is at the head');
  assert.ok(Math.abs(c.pos[0]) < 1e-6 && Math.abs(c.pos[2]) < 1e-6, 'and over the feet');
  const d = cam.aimRay().dir;
  assert.ok(d[0] > 0.99, `turned half round to the right, it looks along +x (${d.map((x) => x.toFixed(2))})`);
  for (let i = 0; i < 200; i++) cam.update(1 / 60, { target: [0, 0, 0], look: [0, 0.05] });
  assert.ok(cam.pitch <= CAMERA.firstPitch + 1e-9, 'and it cannot look past straight down');
});

test('in the first person the body faces the view at full speed, and a third-person hero still turns to its run', () => {
  const side = (view) => {
    const sc = makeScene(R, flat, { combat: true });
    run(sc, 1.5, () => ({ move: [1, 0], camYaw: 0, view, sprint: false }));
    return { yaw: sc.ch.yaw, speed: Math.hypot(sc.ch.vel[0], sc.ch.vel[2]) };
  };
  const first = side('first'); const third = side(null);
  assert.ok(Math.abs(first.yaw) < 0.1, `first person: still facing the view (${first.yaw.toFixed(2)})`);
  const T = createCharacter(createPhysics(R, buildLevel(flat)), { pos: [0, 0, 0] }).T;
  assert.ok(first.speed > T.strafe + 0.5, `and running at a run, not a strafe (${first.speed.toFixed(2)} m/s)`);
  assert.ok(Math.abs(Math.abs(third.yaw) - Math.PI / 2) < 0.2, `third person: turned to where it runs (${third.yaw.toFixed(2)})`);
});

test('锁定瞄准时第一和第三人称都指向目标的实际高度，松开后恢复自由视线', t=>{
  const phys=createPhysics(R,buildLevel(flat));
  t.after(()=>phys.world.free());
  for(const first of [true,false]){
    const cam=createFollowCamera(phys,{first}),target=[0,0,0], lockAt=[2,3,10];
    cam.reset({target,yaw:0});
    const frame=cam.update(.02,{target,lockAt,aim:true,aimHeight:1.2});
    assert.deepEqual(frame.look,[2,4.2,10]);
    const ray=cam.aimRay();
    const dist=Math.hypot(...frame.look.map((v,i)=>v-ray.from[i]));
    for(let i=0;i<3;i++) assert.ok(Math.abs(ray.from[i]+dist*ray.dir[i]-frame.look[i])<1e-6);
    assert.notDeepEqual(cam.update(.02,{target,aim:true}).look,frame.look);
  }
});

test('近战镜头让开主角后背，锁定目标仍在画面中线，前进方向不变',()=>{
  const phys=createPhysics(R,buildLevel(flat));
  try{
    const target=[0,0,0], lockAt=[0,0,1.65];
    const cam=createFollowCamera(phys);
    cam.reset({target,yaw:0});
    const step=opts=>cam.update(1/60,{target,lockAt,closeLock:true,...opts});
    for(let i=0;i<80;i++)step();
    const {from,dir}=cam.aimRay();
    const lateral=([x,,z])=>Math.abs((x-from[0])*dir[2]-(z-from[2])*dir[0])/Math.hypot(dir[0],dir[2]);
    assert.ok(lateral(target)>.55);
    assert.ok(lateral(lockAt)<.01);
    assert.ok(cam.toWorld([0,1])[1]>.999);
    step({aim:true,aimHeight:.7});
    assert.equal(cam.viewYaw,0);
    cam.reset({target,yaw:0});
    assert.equal(cam.aimRay().dir[0],0);
  }finally{phys.world.free();}
});

test('背靠工场转向弩塔时肩后镜头能退到工场外。屋墙仍挡镜头，前面的掩体仍挡射线',t=>{
  const phys=createPhysics(R,buildLevel(flat));
  t.after(()=>phys.world.free());
  const target=[0,0,0];
  const fort=id=>({tag:'fort',id,cameraFade:true});
  phys.addBox(fort('shop'),[0,0,-1.4],[1.2,1.6,1]);
  const wall=phys.addBox({tag:'solid',id:'wall'},[0,0,-4],[3,2,.25]);
  phys.addBase(fort('tower'),[0,0,1.6],.58,2.3);
  phys.step(1/60);
  const cam=createFollowCamera(phys);
  cam.reset({target,pitch:0});
  const frame=cam.update(1/60,{target});
  assert.ok(!frame.tooClose && frame.pos[2]<-2.4 && frame.pos[2]>-3.75);
  assert.ok(phys.sweepBall([0,1.5,0],[0,0,-1],5,.22)<.4);
  const ray=cam.aimRay();
  assert.deepEqual(ray.from,frame.sightFrom);
  assert.ok(ray.from[2]>-.4 && ray.from[2]<=0);
  assert.equal(phys.ray(ray.from,ray.dir,8).id,'tower');
  assert.equal(phys.ray(frame.pos,ray.dir,8).id,'shop');
  phys.removeSolid(wall);phys.step(1/60);
  cam.reset({target,pitch:0});
  assert.ok(cam.cur>4.5);
  for(let i=0;i<60;i++)cam.update(1/60,{target,aim:true,lockAt:[0,0,8],aimHeight:1.6});
  const {from,dir}=cam.aimRay();
  assert.ok(from[2]>-.4);
  const d=Math.hypot(from[0],from[1]-1.6,8-from[2]);
  assert.ok(Math.abs(from[0]+dir[0]*d)<1e-6);
  const first=createFollowCamera(phys,{first:true});
  first.reset({target});
  assert.deepEqual(first.aimRay().from,first.pos);
});
