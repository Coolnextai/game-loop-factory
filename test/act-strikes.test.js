import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { Box3, Line3, Ray, Vector3 } from 'three';
import { OBB } from 'three/addons/math/OBB.js';
import { loadLibrary } from '../src/act/clips.js';
import { createFigure } from '../src/act/figure.js';
import { dressFigure } from '../src/act/gear.js';
import { weaponLook } from '../src/act/looks.js';
import { bladeTrack } from '../src/act/blade-track.js';
import { bindArmaments, heldShape } from '../src/act/armaments.js';
import { GRIP } from '../src/act/rig.js';
import { makeScene, run, DT } from '../src/act/sim.js';

test('同一输入换动作不改命中，换命中不改动作、镜头与脚步', async () => {
  await R.init();
  const read = path => JSON.parse(fs.readFileSync(new URL('../' + path, import.meta.url)));
  const {source, common, variants} = read('docs/data/acceptance/strike-comparison.json');
  const lib = loadLibrary(read('src/act/anim/ual.json'));
  function trial(id) {
    const sc = makeScene(R, {...read('src/act/levels/' + source + '.json'), ...common, ...variants[id]}, {combat:true});
    const {ch, cb, phys} = sc, cam = sc.follow(), path = [];
    const target = cb.foes.find(f=>f.id==='dummy-2'), start = [...target.ch.feet];
    const figure = createFigure(lib, {weapon:'blade'});
    let hit, anim;
    try {
      for(let i=0; i<60; i++){
        run(sc, DT, ()=>({attack:i>=4 && i<8, move:i>50?[1,0]:[0,0], yaw:Math.PI}));
        figure.update(ch.anim, DT);
        const view = cam.update(DT,{target:ch.feet,look:i>50?[.01,0]:[0,0]});
        path.push([...ch.feet,...view.pos]);
        if (ch.anim.fight?.phase==='active') anim = ch.anim.fight.anim;
        if (hit===undefined && cb.events.some(e=>e.type==='hit' && e.to===target.id)) {
          hit=i;
          // Sample the weapon the player actually sees on the first contact frame.
          figure.root.position.fromArray(ch.feet);
          figure.root.rotation.y=ch.yaw;
          const tip=figure.rig.inHand.localToWorld(new Vector3(...figure.rig.edge[1]));
          const [x,y,z]=target.ch.feet;
          const {radius,height}=target.ch.T;
          assert.ok(Math.hypot(tip.x-x,tip.z-z)<radius && tip.y>y+radius && tip.y<y+height-radius,
            id+' 刀尖尚未碰到面前的目标就已结算命中');
        }
      }
      return {path, hit, anim, hp:target.hp, distance:Math.hypot(...start.map((v,j)=>v-target.ch.feet[j]))};
    } finally { cb.nav?.dispose(); phys.world.free(); }
  }
  const a=trial('strike-base'), b=trial('strike-motion'), c=trial('strike-impact');
  assert.ok(a.hit!==undefined && a.hp<20);
  assert.notEqual(a.anim,b.anim);
  assert.deepEqual({...b,anim:a.anim},a);
  assert.deepEqual(c.path,a.path);
  assert.equal(c.anim,a.anim);
  assert.equal(c.hit,a.hit);
  assert.equal(c.hp,20);
  assert.ok(c.distance>3 && a.distance<.3);
});

// Compare the actual oriented boxes, including blade thickness, guard and
// pommel. A centre line alone can miss an overlap with the head or off arm.
function bounds(mesh) {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  return new OBB().fromBox3(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
}

// Independent distance from the rendered edge to the target capsule surface.
function gapToTarget(base, tip, {feet, T:{height, radius}}) {
  const start = new Vector3(...feet), closest = new Vector3(), top = start.clone();
  start.y += radius;
  top.y += height - radius;
  const up = new Ray(start, new Vector3(0,1,0));
  const d = up.distanceSqToSegment(base, tip, closest);
  if (closest.y > top.y) return new Line3(base,tip).closestPointToPoint(top,true,closest).distanceTo(top) - radius;
  return Math.sqrt(Math.max(0,d)) - radius;
}

test('动作引用必须存在，致伤段不能跨过实物之间的空隙', () => {
  assert.throws(()=>bindArmaments({strikes:{blade:'missing'}}),/找不到动作集/);
  const parts=[0,1].map(y=>({at:[0,y,0],size:[.04,.5,.04]}));
  const item={id:'piece',armament:{parts,edge:[[0,0,0],[0,1,0]],radius:.02}};
  assert.throws(()=>heldShape(item),/接触段/);
  parts.push({at:[0,.5,0],size:[.04,.5,.04]});
  assert.deepEqual(heldShape(item).edge,item.armament.edge);
});

test('同一动作集换单手和双手装备，握点、实刃、目标和收势保持一致', async () => {
  await R.init();
  const read=path=>JSON.parse(fs.readFileSync(new URL('../'+path,import.meta.url)));
  const {source,common,group}=read('docs/data/acceptance/strike-comparison.json');
  const {weapon:{id,name,...armament},strikes}=read('docs/data/acceptance/strike-kit.json');
  const gym=read('src/act/levels/'+source+'.json'), lib=loadLibrary(read('src/act/anim/ual.json'));
  const item={id,name,armament,kind:'gear',slot:'weapon'};
  const arcs={};
  for(const weapon of [id,'blade']) for(const env of ['open','wall','ceiling','group','empty']) {
    if(weapon!==id && (env==='empty'||env==='group')) continue;
    const level={...gym,...common,items:[...gym.items,item],pieces:[...gym.pieces],
      start:{equip:{weapon:id},bag:[{item:'blade',n:1}]},
      actionSets:{shared:strikes},strikes:{[id]:'shared',blade:'shared'}};
    if(env==='wall')level.pieces.push({kind:'box',id:'wall',at:[-3,0,-32.08],size:[4,3,.15]});
    if(env==='ceiling')level.pieces.push({kind:'box',id:'roof',at:[-3,2.02,-32],size:[5,.12,5]});
    if(env==='group')level.pieces=level.pieces.map(p=>group[p.id]?{...p,at:group[p.id]}:p);
    if(env==='empty')level.pieces=level.pieces.filter(p=>p.id!=='dummy-2');
    const sc=makeScene(R,level,{combat:true}), {cb,ch,phys,world}=sc;
    try {
      if(weapon!==id)assert.equal(world.equip.swapWeapon(),weapon);
      assert.equal(cb.weapon,weapon);
      const target=cb.foes.find(f=>f.id==='dummy-2');
      const fig=createFigure(lib,{weapon:null}), {rig}=fig;
      const update=(fig,c)=>{
        fig.root.position.fromArray(c.feet); fig.root.rotation.y=c.yaw;
        fig.update(c.anim,DT,{pos:c.feet,yaw:c.yaw,phys}); fig.root.updateMatrixWorld(true);
      };
      dressFigure(rig).wear({weapon:weaponLook(weapon,cb.looks)});
      const parts=[],hits=[],moves=new Set(),order=[],arc=[],heights=[];
      rig.inHand.traverse(m=>{if(m.isMesh)parts.push(m);});
      assert.ok(parts.length && rig.edge);
      assert.equal(!!rig.grip2,weapon===id);
      const body=rig.bodyMeshes.filter(m=>m.parent.name!=='hand_r' && !(rig.grip2 && m.parent.name==='hand_l'));
      const point=p=>rig.inHand.localToWorld(new Vector3(...p));
      const palm=side=>rig.B('hand_'+side).localToWorld(new Vector3(0,GRIP.along,0));
      let previous;
      for(let i=0;i<202;i++) {
        // Keep the facing fixed even when removing the centre target.
        run(sc,DT,()=>({attack:i>=12 && i<77,move:[0,0],view:'shoulder',camYaw:Math.PI,yaw:Math.PI}));
        update(fig,ch);
        const a=cb.hero.act, where=weapon+' '+env+' 第 '+i+' 帧';
        if(a?.strike) {
          moves.add(a.spec.id);
          assert.ok(a.strike===strikes[a.spec.id],where+' 未使用共享动作');
        }
        const contacts=cb.events.filter(e=>e.type==='hit');
        const hit=contacts.some(e=>e.to===target?.id);
        for(const e of contacts) order.push(e.to);
        if(!rig.inHand.visible) {assert.ok(!hit && !a?.frame); continue;}
        assert.ok(palm('r').distanceTo(point([0,0,0]))<.001,where+' 右手脱离');
        if(rig.grip2)assert.ok(palm('l').distanceTo(point([0,rig.grip2,0]))<.001,where+' 左手脱离');
        const [base,tip]=rig.edge.map(point);
        if(previous)assert.ok(previous.distanceTo(tip)<=27*DT+.001,where+' 刃尖突跳');
        previous=tip;
        if(a?.spec?.id==='a1') arc.push(tip.clone().sub(new Vector3(...ch.feet)).applyAxisAngle(new Vector3(0,1,0),-ch.yaw).x);
        if(a?.spec?.id==='h1') heights.push(tip.y-ch.feet[1]);
        if(a?.frame) {
          assert.ok(base.distanceTo(new Vector3(...a.frame.points.grip))<.001,where+' 刃根错位');
          assert.ok(tip.distanceTo(new Vector3(...a.frame.points.tip))<.001,where+' 刃尖错位');
        }
        if(hit) {
          assert.equal(ch.anim.fight.phase,'active');
          assert.ok(gapToTarget(base,tip,target.ch)<=a.frame.radius+.001,where+' 实刃未到');
          hits.push(target.hp);
        }
        const obstacles=body.map(bounds);
        for(const mesh of parts) {
          const box=bounds(mesh);
          assert.ok(!obstacles.some(other=>box.intersectsOBB(other)),where+' 穿过身体');
        }
        for(const mesh of [...parts,...rig.bodyMeshes]) {
          const box=new Box3().setFromObject(mesh,true);
          assert.ok(box.min.y>=-.003,where+' 穿地');
          if(env==='wall')assert.ok(box.min.z>=-32.006,where+' 穿墙');
          if(env==='ceiling')assert.ok(box.max.y<=2.021,where+' 穿顶');
        }
      }
      if(env!=='wall')assert.deepEqual([...moves],['a1','h1']);
      if(weapon===id) {
        arcs[env]=arc;
        assert.deepEqual(hits,env==='wall'||env==='empty' ? [] : [17,10]);
        if(env==='group') {
          assert.deepEqual(order,['dummy-3','dummy-2','dummy-1','dummy-2']);
          assert.ok(Math.min(...arc)<-1.1 && Math.max(...arc)>1.1);
          assert.ok(Math.max(...heights)>2.5 && Math.min(...heights)<.6);
        }
      } else assert.equal(hits.length,env==='wall'?0:2);
      if(target)assert.equal(target.hp,hits.at(-1) ?? 20);
      assert.equal(world.equip.swapWeapon(),weapon===id?'blade':id);
    } finally {cb.nav?.dispose(); phys.world.free();}
  }
  assert.deepEqual(arcs.group,arcs.empty,'普通受击不改变挥动轨迹或卡住武器');
  assert.deepEqual(arcs.open,arcs.empty);
});

test('生成动作按真实剑刃判定，前进遇墙停下，攻击不穿墙', async () => {
  await R.init();
  const read = path => JSON.parse(fs.readFileSync(new URL('../' + path, import.meta.url)));
  const {source, common} = read('docs/data/acceptance/strike-comparison.json');
  const {take, result:{strike}} = read('docs/data/acceptance/strike-generated.json');
  const a1 = {...strike, motion:{...strike.motion,take}};
  const lib = loadLibrary(read('src/act/anim/ual.json'));
  const barrier = {kind:'box',id:'barrier',at:[-3,0,-32.08],size:[4,3,.15]};
  const wallZ = barrier.at[2] + barrier.size[2] / 2;
  for (const wall of [false,true]) {
    const level = {...read('src/act/levels/'+source+'.json'), ...common, strikes:{blade:{a1}}};
    if (wall) level.pieces.push(barrier);
    const sc=makeScene(R,level,{combat:true}), {cb,ch,phys}=sc;
    const target=cb.foes.find(f=>f.id==='dummy-2'), figure=createFigure(lib);
    const {rig}=figure, gear=dressFigure(rig), track=bladeTrack(false), parts=[];
    gear.wear({weapon:weaponLook(cb.weapon)});
    rig.inHand.traverse(m=>{if(m.isMesh) parts.push(m);});
    assert.ok(parts.length && rig.edge);
    const body=rig.bodyMeshes.filter(m=>m.parent.name!=='hand_r');
    const phases=new Set();
    let hits=0, top=0, previous, frozen=false, interrupted=false;
    try {
      for (let i=0;i<105;i++) {
        run(sc, DT, ()=>({attack:i>=4&&i<8,move:[0,0],yaw:Math.PI}));
        figure.root.position.fromArray(ch.feet);
        figure.root.rotation.y=ch.yaw;
        figure.update(ch.anim,DT);
        figure.root.updateMatrixWorld(true);
        top=Math.max(top,target.ch.feet[1]);
        if (cb.events.some(e=>e.type==='obstructed' && e.by===cb.hero.id)) interrupted=true;
        const hit=cb.events.some(e=>e.type==='hit' && e.to===target.id);
        const act=cb.hero.act, phase=ch.anim.fight?.phase;
        const path=track(rig,act,phase,ch.anim.freeze?0:DT);
        if (!ch.anim.fight?.take) { assert.ok(!hit); continue; }
        phases.add(phase);
        assert.ok(rig.inHand.visible && act.frame?.points?.tip, '出手时缺少可见剑刃或对应轨迹');
        const [base,tip]=rig.edge.map(p=>rig.inHand.localToWorld(new Vector3(...p)));
        const {points}=act.frame;
        assert.ok(base.distanceTo(new Vector3(...points.grip))<.001 && tip.distanceTo(new Vector3(...points.tip))<.001,
          '第 '+i+' 帧可见剑刃与判定错位');
        const last=path.samples.at(-1);
        assert.ok(tip.distanceTo(new Vector3(...last.tip))<.003 && base.distanceTo(new Vector3(...last.root))<.003,
          '第 '+i+' 帧拖尾与可见剑刃错位');
        if(previous) assert.ok(tip.distanceTo(previous)<=22*DT+.001, '剑尖相邻帧跳变');
        if(frozen && ch.anim.freeze) assert.ok(tip.distanceTo(previous)<.001, '命中停顿时剑尖仍在移动');
        previous=tip; frozen=ch.anim.freeze;
        const boxes=body.map(bounds);
        for(const mesh of parts) {
          const held=bounds(mesh);
          const j=boxes.findIndex(box=>box.intersectsOBB(held));
          assert.ok(j<0, '第 '+i+' 帧武器穿过 '+body[j]?.parent.name);
          const {min}=new Box3().setFromObject(mesh);
          assert.ok(min.y>=-.001, '第 '+i+' 帧武器穿入地面');
          if(wall) assert.ok(min.z>=wallZ-.001, '第 '+i+' 帧武器穿墙 '+(wallZ-min.z).toFixed(4)+' 米');
        }
        const gap=gapToTarget(base,tip,target.ch);
        assert.ok(gap>=-.001, '剑刃穿入目标');
        if(hit) {
          hits++;
          assert.equal(phase,'active');
          assert.ok(gap<=.046, '未触及目标就已结算命中');
        }
      }
      if (interrupted) assert.ok(wall, '无遮挡时出手被打断');
      else assert.deepEqual([...phases],['windup','active','recover']);
      assert.ok(!cb.hero.act);
      if (wall) {
        // The toes or the weapon can be obstructed before the main capsule.
        assert.ok(ch.feet[2]>=wallZ+ch.T.radius-.01 && ch.feet[2]<common.spawn[2]);
        assert.equal(hits,0); assert.equal(target.hp,20);
      } else {
        assert.equal(hits,1); assert.equal(target.hp,9.6);
        assert.ok(top>.6 && target.ch.feet[2]<-34);
        assert.ok(Math.abs(ch.feet[2]+32.11)<.01 && Math.abs(ch.feet[0]+2.82)<.01);
      }
    } finally { cb.nav?.dispose(); phys.world.free(); }
  }
});

test('生成动作的持械、空中部位接触、脚底与落地，包含低顶和墙边收势', async () => {
  await R.init();
  const read = path => JSON.parse(fs.readFileSync(new URL('../' + path, import.meta.url)));
  const {source,common}=read('docs/data/acceptance/strike-comparison.json');
  const {take,result:{strike}}=read('docs/data/acceptance/strike-flight.json');
  const a1={...strike,motion:{...strike.motion,take}}, lib=loadLibrary(read('src/act/anim/ual.json'));
  for (const obstacle of ['open','wall','ceiling']) {
    const level={...read('src/act/levels/'+source+'.json'),...common,strikes:{blade:{a1}}};
    if(obstacle==='wall') level.pieces.push({kind:'box',id:'wall',at:[-3,0,-32.08],size:[4,3,.15]});
    if(obstacle==='ceiling') level.pieces.push({kind:'box',id:'roof',at:[-3,2.02,-32],size:[5,.12,5]});
    const sc=makeScene(R,level,{combat:true}), {ch,cb,phys}=sc;
    const target=cb.foes.find(f=>f.id==='dummy-2'), fig=createFigure(lib,{weapon:'blade'}), rig=fig.rig;
    dressFigure(rig).wear({weapon:weaponLook(cb.weapon)});
    const parts=[], body=rig.bodyMeshes.filter(m=>m.parent.name!=='hand_r');
    rig.inHand.traverse(m=>{if(m.isMesh)parts.push(m);});
    let hits=0, peak=0, landed=false;
    try {
      for (let i=0;i<108;i++) {
        run(sc,DT,()=>({attack:i>=12 && i<16,move:[0,0],yaw:Math.PI}));
        fig.root.position.fromArray(ch.feet);fig.root.rotation.y=ch.yaw;
        fig.update(ch.anim,DT,{pos:ch.feet,yaw:ch.yaw,phys});fig.root.updateMatrixWorld(true);
        peak=Math.max(peak,ch.feet[1]);
        if(peak>.05 && ch.grounded)landed=true;
        if(rig.inHand.visible && obstacle==='wall')
          for(const mesh of parts)assert.ok(new Box3().setFromObject(mesh).min.z>=-32.006,'持械或收势穿过墙');
        if(!cb.hero.act?.frame)continue;
        const boxes=body.map(bounds);
        for(const part of parts)assert.ok(!boxes.some(box=>box.intersectsOBB(bounds(part))),'武器与身体交叠');
        for(const mesh of [...rig.bodyMeshes,...parts]){
          const b=new Box3().setFromObject(mesh);
          assert.ok(b.min.y>=-.003,'身体或武器穿过地面');
          if(obstacle==='wall')assert.ok(b.min.z>=-32.006,'肢体穿墙');
          if(obstacle==='ceiling')assert.ok(b.max.y<=2.021,'穿过低顶');
        }
        if(cb.events.some(e=>e.type==='hit'&&e.to===target.id)){
          hits++;
          assert.equal(ch.mode,'air');
          assert.ok(ch.feet[1]>.25);
          const segment=[strike.contact.from,strike.contact.to].map(k=>rig.B(k).getWorldPosition(new Vector3()));
          assert.ok(gapToTarget(...segment,target.ch)<=strike.contact.radius);
          assert.ok(gapToTarget(...rig.edge.map(v=>rig.inHand.localToWorld(new Vector3(...v))),target.ch)>.3);
        }
      }
      assert.equal(hits,obstacle==='open'?1:0);
      assert.equal(target.hp,obstacle==='open'?9.6:20);
      if(obstacle==='open')assert.ok(peak>.34 && landed);
      if(obstacle==='ceiling')assert.ok(peak<.23);
      assert.ok(ch.grounded && !cb.hero.act);
    } finally {cb.nav?.dispose();phys.world.free();}
  }
});
