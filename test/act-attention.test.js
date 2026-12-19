// SU.33. Look at someone, call them, walk past them and settle nearby.
// A screen target and a request for attention are different actions.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { createPeople } from '../src/act/mods/people.js';
import { turnToward } from '../src/act/attention.js';
import { makeScene, run } from '../src/act/sim.js';
import { beginPort, tendTown } from '../platform/isle/port/town.js';
await R.init();

const dt = 1/60;
const gap = (a,b) => Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
const actor = {kind:'person',id:'walker',name:'旅人',at:[0,0,0],yaw:0,say:['你好']};
function yard({tune={},routine}={}) {
  const hero = {feet:[0,0,-6],yaw:0,T:{height:1.8}};
  const people = createPeople({hero,tune,phys:{addBox(){},placeBox(){}},level:{spots:[{...actor,routine}]}});
  const step = (n, intent={}) => {
    for (let i=0;i<n;i++) people.step(dt,intent);
    return people.shapes()[0];
  };
  return {hero,people,step};
}

test('a distant focus does not stop a walk or turn the walker until the player actually calls', () => {
  const {people,step} = yard({routine:[{at:[3,0]}]});
  const aim = {lock:true,camYaw:0};
  const strolling = step(42,aim);
  assert.equal(people.readout().focus?.id,actor.id);
  assert.equal(strolling.doing,'walk');
  assert.ok(strolling.at[0]>.8 && gap(strolling.yaw,Math.PI/2)<.04);
  const called = step(1,{...aim,talkPressed:true});
  assert.equal(called.doing,'stand');
  assert.ok(people.events.some(e=>e.type==='call'));
  const atCall = [...called.at],waiting = step(45);
  assert.deepEqual(waiting.at,atCall);
  assert.ok(gap(waiting.yaw,Math.atan2(-atCall[0],-6))<.04);
  assert.ok(step(380).at[0]>atCall[0]);
});

test('proximity, rest, walking away and the edge of the greeting zone use the same decision', () => {
  const {step,hero,people} = yard({routine:[{at:[0,0],do:'work',yaw:0}]});
  hero.feet[2]=-1.9;
  assert.equal(step(5).doing,'work','brief pass');
  hero.feet[2]=-2.1;
  assert.equal(step(60).yaw,0);
  hero.feet[2]=-1.8;
  let before = step(60);
  assert.ok(gap(before.yaw,Math.PI)<.04);
  for (let i=0;i<100;i++) {
    hero.feet[2]=i%2?-2.03:-1.97;
    const after=step(1);
    assert.equal(after.doing,'stand');
    assert.ok(gap(after.yaw,before.yaw)<1e-6);
    before=after;
  }
  hero.feet[2]=-2.6;
  const left=step(60);
  assert.ok(gap(left.yaw,0)<.04 && left.doing==='work');
  hero.feet[2]=-1.6;
  step(30);people.reset();
  assert.equal(step(1).doing,'work');
  assert.ok(gap(turnToward(Math.PI-.06,-Math.PI+.06,.04),Math.PI-.02)<1e-6);
});

test('tuning automatic attention to zero still allows a deliberate near conversation', () => {
  const {step,hero} = yard({tune:{heed:0}});
  hero.feet[2]=-1.4;
  assert.equal(step(38).yaw,0);
  step(1,{talkPressed:true});
  assert.ok(gap(step(50).yaw,Math.PI)<.04);
});

test('a wall blocks attention, talk and selection even within arm’s reach', () => {
  const level = {name:'room',spawn:[0,0,-1.55],pieces:[
    {kind:'box',at:[0,-1,0],size:[10,1,10]},actor,
    {kind:'box',at:[0,0,-.8],size:[5,3,.16]},
  ]};
  const sc = makeScene(R,level,{ combat:false });
  const pm = sc.mods.find(m=>m.id==='people');
  run(sc,1,()=>({lock:true,camYaw:0,talk:true}));
  const draw=pm.shapes().find(s=>s.id===actor.id);
  assert.equal(draw.yaw,0);
  assert.equal(draw.focused,false);
  assert.equal(pm.reach(),Infinity);
  assert.equal(pm.readout().open,null);
  sc.ch.teleport([1.2,0,0],-Math.PI/2);
  run(sc,1);
  assert.equal(pm.readout().near.id,actor.id);
});

test('the port work cycle never snaps on a distant idle or along the former 3.6 m boundary', () => {
  const hero = {};
  const s=beginPort({hero,pets:[{}],wild:[],bag:[],time:0});
  const worker=s.port.people[0];
  let peak=0;
  const tick = (distance) => {
    hero.x=worker.x;hero.z=worker.z-distance;
    s.time+=dt;
    const before = s.port.people.map(q=>q.yaw);
    tendTown({s,hero},dt);
    s.port.people.forEach((p,i)=>{peak=Math.max(peak,gap(before[i],p.yaw));});
  };
  for (let i=0;i<600;i++) tick(20);
  for (let i=0;i<60;i++) {
    tick(3.6+(i%2?.004:-.004));
    assert.equal(worker.looking,false);
  }
  for (let i=0;i<60;i++) tick(1.7);
  assert.equal(worker.looking,true);
  assert.ok(peak<=5*dt+1e-8,peak);
});
