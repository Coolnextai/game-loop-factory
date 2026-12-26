import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {buildLevel} from '../src/act/level.js';
import {makeScene,run,shoot as loose} from '../src/act/sim.js';
import {createSiege,soldierPose} from '../src/act/siege.js';
import {createMade} from '../src/act/made.js';
import fs from 'node:fs';
import {Vector3} from 'three';
import {dressBody,armour} from '../src/act/host-art.js';
import {createSoldier} from '../src/act/soldier.js';
import {loadLibrary} from '../src/act/clips.js';
import {workshop} from '../scripts/daybreak.mjs';
import {watchWithTown} from '../scripts/twilight.mjs';

await R.init();
const lib=loadLibrary(JSON.parse(fs.readFileSync(new URL('../src/act/anim/ual.json',import.meta.url))));
const spec=watchWithTown(workshop());
function field(t) {
  const sc=makeScene(R,spec,{combat:true});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  const mod=id=>sc.mods.find(m=>m.id===id);
  run(sc,.25);
  return {sc,pets:mod('pets'),line:mod('line'),waves:mod('waves')};
}

test('三夜逐入口按真实兵种出战。野兽仍在原栖息地，无编队的旧作品不改兵种',()=>{
  const entrances=new Set();
  for(let cycle=0;cycle<3;cycle++){
    const lv=buildLevel(spec,{meta:{stats:{cycle}}});
    for(const f of lv.foes){
      if(f.lane){
        entrances.add(f.lane);
        const k=lv.foeKinds[f.type];
        assert.ok(k.rank && !f.pet && !k.flies && k.base!=='dog' && lv.bodies[k.body].soldier);
      }else if(f.pet)assert.ok(lv.bodies[lv.foeKinds[f.type].body].familiar);
    }
  }
  assert.equal(entrances.size,4);
  const original=structuredClone(spec);
  delete original.line.squad;
  assert.equal(buildLevel(original).foes.find(f=>f.lane).type,'kind5');
  const bad=structuredClone(spec);
  bad.line.squad.columns.road2[0]=['missing'];
  assert.throws(()=>buildLevel(bad),/兵种/);
  bad.line.squad.battery.speed=4;
  assert.throws(()=>buildLevel(bad),/弩车/);
  bad.pets.assist.secs=0;
  assert.throws(()=>buildLevel(bad),/协攻/);
});

test('猎弓跨三十米射中谁，同行伙伴就去打谁。空射不派、驻守不动、击倒目标后归队',t=>{
  const {sc,pets,line,waves}=field(t);
  const cb=sc.cb;
  pets.adopt('sprig');pets.adopt('agate');
  assert.ok(line.station('agate','north-ridge-post'));
  assert.ok(sc.world.equip.put('field-bow'));
  assert.ok(waves.call());
  const marks=()=>pets.readout().roster;
  const high=[sc.ch.feet[0],sc.ch.feet[1]+30,sc.ch.feet[2]-20];
  assert.ok(loose(sc,high).some(q=>q.events.some(e=>e.type==='shoot')));
  assert.ok(!marks().some(u=>u.target));
  const flag=line.threats.find(f=>f.squadRole==='captain');
  const from=[...sc.ch.feet];
  const hit=loose(sc,flag,{after:1.2}).flatMap(q=>q.events).find(e=>e.type==='arrowHit' && e.by==='hero');
  assert.ok(hit?.to && Math.hypot(from[0]-hit.at[0],from[2]-hit.at[2])>30,JSON.stringify(hit));
  const [hunter,sentry]=marks();
  assert.equal(hunter.target,hit.to);
  assert.equal(sentry.target,null);
  assert.equal(sentry.post,'north-ridge-post');
  assert.ok(line.readout().batteries.find(p=>p.id==='north-ridge').manned);
  run(sc,1.6);
  assert.ok(marks()[0].at[2]>hunter.at[2]+3);
  assert.deepEqual(marks()[1].post,sentry.post);
  const f=cb.foes.find(o=>o.id===hit.to);
  cb.strike(f.id,{dmg:1000},[f.ch.feet[0],f.ch.feet[1],f.ch.feet[2]+1],'test');
  run(sc,.17);
  assert.ok(!marks()[0].target && !pets.actor('sprig').order);
});

test('倒地释放岗位。复原回原岗，若被替补接管则跟随主角',t=>{
  const {sc,pets,line}=field(t);
  pets.adopt('sprig');pets.adopt('agate');
  assert.ok(line.station('sprig','post2'));
  const wound=()=>{
    sc.cb.strike('ally:sprig',{dmg:999},[0,2,0],'test');
    run(sc,.14);
    const u=pets.readout().roster[0];
    assert.ok(u.rest>0 && !u.post && !line.placer.onSpot('post2'));
    return u.rest+.2;
  };
  run(sc,wound());
  assert.equal(line.placer.onSpot('post2').unit.id,'sprig');
  const secs=wound();
  assert.ok(line.station('agate','post2'));
  run(sc,secs);
  assert.equal(line.placer.onSpot('post2').unit.id,'agate');
  assert.equal(pets.readout().roster[0].post,null);
});

test('鼓舞只覆盖附近同队。击倒旗手即散，冰地打断已压枪的冲锋',()=>{
  const actor=(id,rank,x,z)=>({id,def:{rank,speed:3},ch:{feet:[x,0,z],T:{radius:.34}},hp:9,lane:{path:[]},li:1});
  const walkers=[actor('lead','captain',0,11),actor('rider','rider',0,9),actor('rear','breach',0,40)];
  const [lead,rider,rear]=walkers,events=[];
  const combat={time:1,hero:actor('hero','',0,0),allies:[],clearLine:()=>true};
  const squad=createSiege({cfg:spec.line.squad,walkers,combat,guard:{at:[0,0,0]},events,
    level:{foes:walkers.map(f=>({id:f.id,wave:1,from:'gate'}))},put:()=>[]});
  const step=(f,dt=.1)=>squad.act(f,dt,()=>{},3,f.ch.feet[2]);
  step(lead);
  assert.ok(squad.boost(rider)>1 && squad.boost(rear)===1);
  lead.hp=0;
  assert.equal(squad.boost(rider),1);
  assert.deepEqual(step(rider).drive.vel,[0,0]);
  rider.slowT=1;step(rider);
  assert.equal(rider.charge,null);
  rider.slowT=0;combat.time+=9;
  step(rider);
  combat.hero.ch.feet[0]=8;
  for(let i=0;i<39;i++)step(rider,1/60);
  assert.ok(step(rider,1/60).drive.vel[1]<-10,'压枪后敌人侧移不能拐弯');
});

test('造型只读战斗姿态。头盔、耳尖和武器没有异常长的尖刺，颜色与动作独立',()=>{
  const seen=new Set();
  for(const body of Object.values(spec.bodies)){
    if(!body.familiar)continue;
    const m=createMade({...body,parts:[]});
    const actor={f:{hp:1,ch:{anim:{speed:2}},gnawT:0},m,body,hitT:0};
    const pose=dressBody(actor);
    pose(.13,false);m.root.updateMatrixWorld();
    const poses=new Map();
    m.rig.lift.traverse(o=>poses.set(o,o.quaternion.clone()));
    pose(.14,false);
    assert.ok([...poses].some(([o,q])=>!o.quaternion.equals(q)),body.name);
    m.root.traverse(o=>{
      if(!o.geometry)return;
      const g=o.geometry;
      if(seen.has(g))return;
      seen.add(g);g.computeBoundingBox();
      const {min,max}=g.boundingBox;
      for(const axis of ['x','y','z']){
        assert.ok(Number.isFinite(max[axis]-min[axis]));
        assert.ok(max[axis]-min[axis]<2.4,body.name);
      }
    });
  }
  assert.ok(seen.size>15,String(seen.size));
});

test('在断桥坡脚召回，同行者脚底不能埋进旁边的高坡，随后能追上主角',t=>{
  const {sc,pets,line}=field(t);
  pets.adopt('sprig');
  assert.ok(line.station('sprig','spur-post'));
  const x=7.9,z=-16.12;
  sc.ch.teleport([x,sc.level.groundAt(x,z)+.14,z]);
  assert.ok(pets.recall('sprig'));
  const a=pets.actor('sprig').ch,[px,py,pz]=a.feet;
  assert.ok(py>=sc.level.groundAt(px,pz)-.01);
  run(sc,1.9,()=>({move:[0,1]}));
  assert.ok(a.feet[2]>pz+3,'被召回的伙伴要能自行移动');
});

test('白模和着装共用挥击、破门与发射时刻。起手先收，接触帧伸出，格挡打断不会伪造后坐',()=>{
  const anim={pose:'idle',speed:0,vy:0,below:0,acc:0,turn:0},f={hp:1,ch:{anim},squadRole:'breach'};
  const body=spec.bodies['army-sapper'];
  const axe=createSoldier(lib,body.soldier,{height:body.collider.height,dress:armour});
  const swing=(phase,u)=>{
    anim.fight={pose:'swing',phase,u};
    const motion=soldierPose(f,1);
    axe.update(anim,1/60,{motion});axe.root.updateMatrixWorld(true);
    const blade=new Vector3(0,.62,.2).applyMatrix4(axe.props.tool.matrixWorld);
    return {stroke:motion.stroke,blade};
  };
  const wind=swing('windup',.72),hit=swing('active',.45),end=swing('recover',1);
  assert.ok(wind.stroke<0 && hit.stroke===1 && Math.abs(end.stroke)<.01);
  assert.ok(wind.blade.y>hit.blade.y+.5 && hit.blade.z>wind.blade.z+.4,'斧头先举过头，再劈到面前');
  assert.ok(Math.abs(swing('windup',1).stroke-swing('active',0).stroke)<.001);
  assert.ok(Math.abs(swing('active',1).stroke-swing('recover',0).stroke)<.001);
  anim.fight=null;
  f.gnawT=.8;
  assert.ok(soldierPose(f,2).stroke<0);
  f.gnawT=0;f.lastBreach=2.2;
  assert.equal(soldierPose(f,2.2).stroke,1);
  assert.equal(soldierPose(f,2.6).stroke,0);
  f.siegeDraw=.9;
  assert.equal(soldierPose(f,3).kick,0);
  f.siegeDraw=0;
  assert.equal(soldierPose(f,3.1).kick,0);
  f.lastSalvo=4;
  assert.ok(soldierPose(f,4.05).kick>.99 && !soldierPose(f,4.45).kick);
});
