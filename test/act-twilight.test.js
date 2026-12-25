import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { createWheel, wheelOf, applyChoice } from '../src/act/wheel.js';
import { coveredRoads } from '../src/act/defense.js';
import { addModMeshes } from '../src/act/modview.js';
import { fieldTrail, canMark } from '../src/act/trails.js';
import { advanceTrail, homeTrail } from '../src/act/mapview.js';
import { fTarget } from '../src/act/mods/index.js';
import { itemIcon } from '../src/act/loadout.js';
import { PerspectiveCamera, Vector3, Group, Matrix4, InstancedMesh, MeshLambertMaterial, PlaneGeometry, SphereGeometry } from 'three';
import { workshop } from '../scripts/daybreak.mjs';
import { watchWithTown } from '../scripts/twilight.mjs';
import { buildLevel } from '../src/act/level.js';
import { createCharacter } from '../src/act/controller.js';
import { createPhysics } from '../src/act/physics.js';
import { bodiesOf, checkBodies } from '../src/act/bodies.js';
import { nextRun, startMeta } from '../src/act/world.js';
import { makeScene, run } from '../src/act/sim.js';
import { cleanMeta } from '../src/act/save.js';
import { createHealthBar } from '../src/act/healthbar.js';
import { hearthFire, fireCourt, cabinTrim, caravanTent, signalLamp } from '../src/act/hearth.js';
import { raiders, fragments } from '../src/act/watch-fight.js';
import { campArt, watchTower, districtProps, districtGround } from '../src/act/camp-art.js';

await R.init();
const spec=watchWithTown(workshop());
const close=sc=>{sc.cb.nav.dispose();sc.phys.world.free();};
const mod=(sc,id)=>sc.mods.find(m=>m.id===id);
const use=sc=>run(sc,.1,t=>({talk:t<.025}));
// Press the real interact key once per pass, waiting for the indicated
// region. Never bypass the capture module with a direct recruit call.
function tighten(sc){
  const c=mod(sc,'catch'),p=mod(sc,'pets');
  assert.ok(c.meter());
  assert.equal(p.arrival,null);
  for(let i=0;i<4 && c.meter();i++){
    for(let j=0;j<80 && !c.meter()?.ok;j++)run(sc,1/60);
    assert.ok(c.meter()?.ok);
    use(sc);
  }
  assert.equal(c.meter(),null);
}
const collect=(things,id)=>{
  const box=things.chest(id);
  for(const d of box.list()) assert.ok(box.take(d,d.n || 1));
};

test('旧版三夜各自等玩家开战。走完三夜进尾声，存读后留守设施仍在',async t=>{
  // This archived, passive seven-tower route isolates the three ways to break
  // the crown shield. The live campaign (scripts/twilight-contacts.mjs)
  // uses squads and must account for destroyed towers between waves.
  const base=workshop(), spec=watchWithTown(workshop());
  delete spec.line.squad;
  for(const id of ['kind5','kind6','shell','monarch']){
    const {hp,gnaw}=base.foeKinds[id];
    Object.assign(spec.foeKinds[id],{hp,gnaw});
  }
  // Pin all three archived rosters. Later reinforcements belong to the
  // squad campaign, never to this pre-squad shield comparison.
  const oldBudgets=[[4,5,7],[5,5,8],[6,6,8]];
  spec.waves.watch.chapters.forEach((c,n)=>c.table.forEach((row,i)=>{row.budget=oldBudgets[n][i];}));
  const builds=[
    [['post1','turret'],['post6','ballista']],
    [['post3','ballista'],['post2','ballista'],['watch-0','turret']],
    [['watch-2','ballista'],['watch-3','ballista']]
  ];
  let meta;
  for(let i=0;i<=3;i++) {
    const sc=makeScene(R,spec,{combat:true,meta});
    try {
      const w=mod(sc,'waves'), l=mod(sc,'line');
      run(sc,.18);
      assert.equal(sc.level.cycle,i);
      assert.equal(w.hour,'day');
      assert.equal(w.waitingForCall(),true);
      assert.equal(w.readout().wave,0);
      if(i)assert.ok(l.readout().put.length>=2);
      if(i===3){
        assert.match(w.chips()[0].text,/自由守夜/);
        assert.ok(sc.level.spots.some(p=>p.id==='caravan-gift'));
        break;
      }
      assert.deepEqual([...w.incoming],i===1?['road3']:i===2?['road1','road2']:['road1']);
      assert.equal(sc.cb.foes.some(f=>f.type==='monarch'),i===2);
      // Replay the exact same day-three checkpoint with only the
      // response to the shield changed. Earlier games keep plain armour.
      if(i===2) {
        for(const plan of ['只放弩','草灵','挥剑']) await t.test(plan,()=>{
          const branch=makeScene(R,spec,{combat:true,meta:structuredClone(meta)});
          try {
            run(branch,.18);
            lastNight(branch,builds[i],plan);
          } finally {close(branch);}
        });
        lastNight(sc,builds[i],'火油');
      } else {
        for(const [slot,id] of builds[i])assert.ok(l.build(slot,id),slot);
        assert.ok(w.call());
        for(let j=0;j<150 && !l.lost && !w.held;j++) {
          run(sc,1);
          if(!w.intermission)continue;
          if(!i && w.readout().wave===1){
            const money=sc.world.state.wallet.gold;
            run(sc,10);
            assert.equal(w.readout().wave,1,'等玩家点下一波');
            assert.equal(w.intermission,true);
            l.point('post1');l.order('move');
            assert.equal(l.moving.t.spot,'post1');
            l.order('cancel');
            assert.equal(sc.world.state.wallet.gold,money);
          }
          assert.ok(w.call());
        }
      }
      assert.equal(w.held,true,'night '+(i+1));
      assert.equal(w.hour,'dawn');
      assert.equal(w.readout().wave,3);
      const saved=nextRun(sc.world.meta(),spec,{rest:true}).meta;
      meta=cleanMeta(JSON.parse(JSON.stringify(saved)),{items:sc.world.items}).meta;
    } finally {close(sc);}
  }
  assert.equal(workshop().waves.watch.chapters,undefined);
  assert.equal(workshop().foeKinds.monarch.rage.arrowWard,undefined);
});

function lastNight(sc,sites,plan){
  const king=sc.cb.foes.find(f=>f.type==='monarch');
  const w=mod(sc,'waves'),l=mod(sc,'line');
  for (const [slot,id] of sites)assert.ok(l.build(slot,id));
  assert.equal(l.readout().put.length,7);
  if(plan==='草灵')mod(sc,'pets').adopt('sprig');
  assert.ok(w.call());
  const swing=()=>{
    if(plan!=='挥剑'||king.dormant||king.ch.feet[2]>20)return {};
    const dx=king.ch.feet[0]-sc.ch.feet[0],dz=king.ch.feet[2]-sc.ch.feet[2],d=Math.hypot(dx,dz);
    return {move:d>1.75?[dx/d,dz/d]:[0,0],attack:d<2.5,lock:d<5&&!sc.cb.lock,sprint:true};
  };
  const breaks=[];
  let blocked=0,oil;
  for(let i=0;i<500 && !w.held && !l.lost;i++){
    if(w.intermission) assert.ok(w.call());
    for(const {events,mods} of run(sc,.2,swing)){
      breaks.push(...events.filter(e=>e.type==='wardBreak').map(e=>e.by));
      blocked+=mods.filter(e=>e.type==='bounced' && e.ward).length;
    }
    if(plan==='火油' && blocked && !oil) {
      const x=-1.4,z=4.05;
      oil=l.buildAt([x,sc.level.groundAt(x,z),z],'oil');
      assert.ok(oil);
    }
  }
  if(plan==='只放弩'){
    assert.ok(blocked && king.arrowWard && king.hp>0);
    assert.equal(l.lost,true);
    assert.deepEqual(breaks,[]);
  } else {
    assert.equal(w.held,true,plan);
    assert.deepEqual(breaks,[plan==='草灵'?'ally:sprig':plan==='挥剑'?'hero':oil.id]);
  }
}

test('侧面开晶矿箱也能收到金币。镇上能预览伙伴，返程面向营火，只付一次车费',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try {
    const shop=mod(sc,'people'),things=mod(sc,'things');
    run(sc,.18);
    const wallet=sc.world.state.wallet;
    const before=wallet.gold;
    assert.equal(sc.world.state.crew.roster.length,0);
    use(sc);shop.choose(0);run(sc,.2);
    run(sc,2.8,()=>({move:[0,1]}));
    use(sc);
    assert.deepEqual(shop.choice().options.map(o=>o.model),['ally:sprig','ally:agate']);
    shop.choose(0);
    shop.extra().press();run(sc,.18);
    assert.equal(wallet.gold,before-8-18);
    assert.ok(Math.cos(sc.ch.yaw-Math.atan2(-sc.ch.feet[0],-sc.ch.feet[2]))>.95);
    const chest=sc.level.spots.find(p=>p.id==='cache-3');
    const [x,y,z]=chest.at;
    sc.ch.teleport([x+1.25,y,z],0);
    run(sc,.12); use(sc);
    assert.equal(wallet.gold,before-8-18,'开盖不转账');
    collect(things,chest.id);
    assert.ok(things.readout().opened.includes(chest.id));
    assert.equal(wallet.gold,before-8-18+25);
    assert.equal(things.shapes().some(p=>p.id.startsWith('cache-3-d')),false);
  } finally {close(sc);}
});

test('近身血条限制屏幕宽度，弩臂围绕同一根轴转，模型卸载可重访',()=>{
  const level=buildLevel(spec);
  assert.deepEqual(checkBodies(bodiesOf(level.bodies)),[]);
  const cam=new PerspectiveCamera(62,1,.05,900);
  const bar=createHealthBar({ch:{T:{height:1.2}},hp:3,hpMax:5,aware:true,side:'ally'},0,88);
  bar.update(new Vector3(0,0,-1),cam,{width:800,height:800},1);
  assert.ok(bar.mesh.scale.x*400*cam.projectionMatrix.elements[5]<=88.01);
  const bow=watchTower(spec.line.builds[0].parts);
  assert.equal(bow.aims.length,1);
  assert.equal(bow.root.children.length,2);
  const entry={root:new Group(),replacements:new Set()};
  const frame=campArt(entry,level,spec.presentation.trails);
  const look=(x,z,dt)=>frame(new Vector3(x,4,z),dt,[x,2,z],false);
  look(0,0,.1);
  const count=entry.root.children.length;
  assert.ok(count>0);
  const cart=level.solids.find(o=>o.id===spec.presentation.trails.freight);
  assert.ok(entry.root.children.some(mesh=>mesh.position.equals(new Vector3(...cart.at))));
  assert.equal(level.spots.some(p=>p.id==='caravan-gift'),false);
  const far=()=>look(117,0,.1);
  far();
  assert.ok(entry.root.children.every(o=>!o.visible));
  for(let t=0;t<155;t++)far();
  assert.equal(entry.root.children.filter(o=>o.isMesh).length,0);
  look(0,0,.1);
  assert.equal(entry.root.children.length,count);
});

test('从车夫和营火沿引路走到二十一处地点。直奔林地和白果林时别撞到低树冠',()=>{
  // Only permanent obstructions here. NPCs, combat and a player's own
  // placements are checked separately in the live game.
  const level=buildLevel(spec), phys=createPhysics(R,level);
  const hero=createCharacter(phys,{pos:level.spawn,yaw:level.spawnYaw,tune:level.move||{}});
  try {
    for(const start of [level.spawn,[0,level.groundAt(0,0),0]]) {
      for(const [name,x,z] of level.waves.watch.places) {
        hero.teleport(start,0);
        const path=fieldTrail(level.waves.watch.trails,[start[0],start[2]],[x,z]);
        const distance=([a,b])=>Math.hypot(hero.feet[0]-a,hero.feet[2]-b);
        let i=0;
        for(let step=0;step<2100 && i<path.length;step++){
          const d=distance(path[i]);
          if(d<(i===path.length-1?1.8:2.3)){i++;continue;}
          const [a,b]=path[i];
          phys.step(1/60);
          hero.step({move:[(a-hero.feet[0])/d,(b-hero.feet[2])/d],sprint:true},1/60);
        }
        assert.equal(i,path.length,`${name} 从 ${start} 出发，停在 ${hero.feet}`);
      }
    }
  } finally {phys.world.free();}
});

test('失守说明回到清晨，营火熄灭不会点亮守灯或解锁商队',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try {
    const w=mod(sc,'waves'), l=mod(sc,'line');
    run(sc,.2);
    assert.ok(w.call());
    for(let i=0;i<70 && !l.lost;i++) {run(sc,.5);if(w.intermission)w.call();}
    assert.equal(l.next()?.why,'lost');
    assert.match(l.next().say,/营火.*清晨.*布防/);
    assert.equal(w.held,false);
    assert.equal(sc.plays.canSave,false);
    assert.equal(sc.world.state.stats.cycle || 0,0);
    assert.ok(!sc.level.spots.some(p=>p.id==='caravan-gift'));
  } finally {close(sc);}
});

test('人在行会门框外时先引到正门，走进店才能结束指路',()=>{
  for(const [,x,z,,,via] of spec.waves.watch.town) {
    const path=[...via,[x,z]];
    advanceTrail(path,[x-1.7,0,-.8],true);
    assert.deepEqual(path,[[x,-1.34],[x,z]]);
    advanceTrail(path,[x,0,-1.4],true);
    assert.deepEqual(path,[[x,z]]);
    advanceTrail(path,[x,.15,1.4],true);
    assert.equal(path.length,0);
  }
});

test('雪岭引路走捷径会略过身后的路标。开箱前后能对得上十三处补给',()=>{
  const level=buildLevel(spec);
  const places=level.waves.watch.places;
  assert.equal(places.length,21);
  assert.deepEqual(places.filter(p=>p[0].endsWith('炮台')).map(p=>p[0]),['北坡炮台','断桥炮台']);
  const [,x,z,,,via]=places.find(row=>row[0]==='雪岭');
  const path=[...via,[x,z]];
  advanceTrail(path,[-34,2,-22]);
  assert.deepEqual(path,[[-50,-6],[-56,0]]);
  advanceTrail(path,[x,6,z]);
  assert.equal(path.length,0);
  const caches=places.filter(row=>row[4]);
  assert.equal(new Set(caches.map(row=>row[4])).size,13);
  for(const [name,,,,id] of caches){
    const box=level.spots.find(s=>s.id===id);
    assert.ok(box?.inventory && box.name && box.drops?.length,name);
  }
  const sc=makeScene(R,spec,{combat:true});
  try{
    const things=mod(sc,'things');
    for(const [i,item] of ['ranger','tonic'].entries()){
      const box=level.spots.find(s=>s.id==='area-9-'+i+'-provisions');
      const [x,y,z]=box.at;
      sc.ch.teleport([x+1.3,y,z],0);
      run(sc,.15);
      assert.ok(things.act().includes(box.name));
      use(sc);
      assert.ok(!things.readout().opened.includes(box.id));
      collect(things,box.id);
      assert.equal(sc.world.bag.count(item),i===0?1:3);
      assert.ok(things.readout().opened.includes(box.id));
      use(sc);
      assert.equal(sc.world.bag.count(item),i===0?1:3);
    }
  }finally{close(sc)}
});

test('招募令、晶石、浆果与药瓶的图标可区分，外部输入不能当作图像内容',()=>{
  const supplies=spec.items.filter(i=>i.emblem);
  assert.equal(supplies.length,4);
  assert.equal(new Set(supplies.map(itemIcon)).size,4);
  for(const item of supplies) assert.match(itemIcon(item),/<g><path/);
  assert.doesNotMatch(itemIcon({kind:'material',emblem:'<script>bad</script>'}),/script/);
  const recruit=spec.line.builds.find(b=>b.id==='longbow');
  assert.equal(recruit.parts.filter(p=>p.role!=='aim').length,2);
  assert.equal(watchTower(recruit.parts).aims.length,1);
});

test('分区后地形三角形完全相同，保留法线和颜色缓冲。树林分别按主相机和阴影镜头的视野绘制',()=>{
  const terrain=new PlaneGeometry(144,160,110,126).rotateX(-Math.PI/2);
  terrain.setAttribute('vcolor',terrain.attributes.normal.clone());
  const mat=new MeshLambertMaterial();
  const tiles=districtGround(terrain,mat);
  assert.ok(tiles.children.length>4);
  const triangles=g=>{
    const out=[];
    for(let i=0;i<g.index.count;i+=3) out.push(g.index.array.slice(i,i+3).join(','));
    return out;
  };
  assert.deepEqual(tiles.children.flatMap(m=>triangles(m.geometry)).sort(),triangles(terrain).sort());
  const p=new Vector3();
  for(const {geometry:g} of tiles.children){
    for(const attr of ['normal','position','vcolor'])assert.equal(g.attributes[attr],terrain.attributes[attr]);
    for(const i of g.index.array) {
      p.fromBufferAttribute(g.attributes.position,i);
      assert.ok(g.boundingSphere.distanceToPoint(p)<1e-6);
    }
  }
  const geo=new SphereGeometry(1,32,24);
  const source=new InstancedMesh(geo,mat,30);
  const root=new Group(),xf=new Matrix4();
  source.castShadow=source.receiveShadow=true;
  root.add(source);
  for(let i=0;i<30;i++)source.setMatrixAt(i,xf.makeTranslation(0,1,(i-15)*5));
  const batch={group:source},batches=new Map([[geo,batch]]);
  districtProps({root,batches});
  const parts=batch.group.children;
  assert.ok(parts.length>1 && root.children.length===1 && root.children[0]===batch.group);
  const positions=[];
  for(const m of parts){
    assert.ok(m.castShadow && m.receiveShadow && m.material===mat && m.geometry===geo);
    assert.ok(m.boundingSphere.radius<14);
    for(let i=0;i<m.count;i++){m.getMatrixAt(i,xf);positions.push(xf.elements[14]);}
  }
  assert.deepEqual(positions.sort((a,b)=>a-b),Array.from({length:30},(_,i)=>(i-15)*5));
});

test('远峰守卫发现玩家后只惊动周围，白果林的守卫仍在原地',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try{
    const [peak,orchard]=['keeper-0','keeper-1'].map(id=>sc.cb.foes.find(f=>f.id===id));
    const home=[...orchard.ch.feet];
    const [x,,z]=peak.ch.feet;
    sc.ch.teleport([x,sc.level.groundAt(x,z+3),z+3],Math.PI);
    run(sc,.2);
    peak.aware=true;
    run(sc,3.75);
    assert.ok(peak.watch && peak.dayWatch);
    assert.equal(sc.cb.alarm,false);
    assert.equal(orchard.aware,false);
    assert.ok(Math.hypot(orchard.ch.feet[0]-home[0],orchard.ch.feet[2]-home[2])<.3);
    assert.ok(sc.cb.foes.filter(f=>f.pet).every(f=>!f.watch));
  }finally{close(sc)}
});

test('小数伤害恰好清空生命会晕眩，角色倒下时不显示捉住或误收服',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try{
    const wild=sc.cb.foes.find(f=>f.id==='wild-kind3');
    const capture=mod(sc,'catch');
    const [x,,z]=wild.ch.feet;
    sc.ch.teleport([x,sc.level.groundAt(x,z+1),z+1],Math.PI);
    run(sc,.16);
    wild.hp=21;
    for(let i=0;i<4;i++)sc.cb.strike(wild.id,{dmg:4.2},sc.ch.feet);
    assert.ok(!wild.dazed && wild.hp>4);
    sc.cb.strike(wild.id,{dmg:4.2},sc.ch.feet);
    assert.ok(wild.dazed>0 && wild.hp===1);
    assert.equal(capture.candidate(),wild.id);
    sc.cb.hero.hp=0;
    assert.equal(capture.candidate(),undefined);
    assert.equal(capture.act(),null);
    capture.step(1/60,{talkPressed:true});
    assert.equal(wild.gone,false);
    assert.deepEqual(sc.world.state.crew.roster,[]);
  }finally{close(sc)}
});

test('野外与领养同种岩兽在背包可辨认，图鉴仍按一种记录两只',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try{
    const pets=mod(sc,'pets');
    pets.adopt('agate');
    const wild=sc.cb.foes.find(f=>f.id==='wild-kind3');
    const [x,,z]=wild.ch.feet;
    sc.ch.teleport([x,sc.level.groundAt(x,z+1),z+1],Math.PI);
    run(sc,.16);
    sc.cb.strike(wild.id,{dmg:100},sc.ch.feet);
    use(sc);tighten(sc);
    pets.useGallery(true);
    pets.open();
    const names=pets.choice().collection.entries.map(e=>e.name).sort();
    assert.deepEqual(names,['岩兽 · 领养','岩兽 · 野生'].sort());
    assert.deepEqual(pets.deployables().map(u=>u.name).sort(), names);
    pets.browse('book');
    const book=pets.choice().collection;
    assert.equal(book.owned,1);
    const rock=book.entries.find(e=>e.type==='kind3');
    assert.equal(rock.status,'已收服 ×2');
    assert.ok(rock.skills[0].equipped && !rock.skills[1].equipped);
  }finally{close(sc)}
});

test('两名跟随伙伴有不同的站位，能下令，切成驻守时不被站位带走',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try{
    const pets=mod(sc,'pets');
    pets.adopt('sprig');pets.adopt('agate');
    const [a,b]=['sprig','agate'].map(id=>pets.actor(id));
    run(sc,1.4,()=>({move:[0,1]}));run(sc,1.75);
    assert.ok(a && b && a.followSlot && b.followSlot);
    assert.notEqual(a.followSlot[0],b.followSlot[0]);
    assert.ok(Math.hypot(...[0,2].map(i=>a.ch.feet[i]-b.ch.feet[i]))>1);
    assert.ok(Number.isFinite(pets.reach()));
    const post=sc.level.spots.find(s=>s.id==='post2');
    pets.deployables().find(p=>p.id==='sprig').station(post,()=>{});
    run(sc,1.1,()=>({move:[1,0]}));
    assert.equal(a.followSlot,null);
    assert.ok(Math.hypot(a.ch.feet[0]-post.at[0],a.ch.feet[2]-post.at[2])<.8);
  }finally{close(sc)}
});

test('布防只标记预告的道路，截去灯塔内侧，拐点、相切和零长路段都能处理',()=>{
  const lanes=[{id:'bend',path:[[-10,4],[0,4],[0,4],[0,0]]},{id:'touch',path:[[-10,5],[0,5]]}];
  const r=coveredRoads(lanes.slice(0,1),[0,0,0],2,[0,10,0],5);
  assert.deepEqual(r,[{name:'bend',segments:[[[-3,4],[0,4]],[[0,4],[0,2]]]}]);
  assert.deepEqual(coveredRoads(lanes.slice(1),[0,0,0],2,[-5,0,0],5),[]);
  assert.deepEqual(coveredRoads(lanes,[0,0,0],2,[0,0,0],1),[]);
});

test('北哨预览不动存粮，雇佣令和材料不足可换付法，升级同一座弩后只按花过的金退',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try {
    run(sc,.18);
    const l=mod(sc,'line'),w=mod(sc,'waves'),{bag,state}=sc.world;
    l.point('post1');
    const plan=l.choice().deployment;
    assert.equal(l.choice().deployment,plan);
    assert.equal(plan.rows.length,6);
    assert.equal(plan.rows[0].r,12);
    assert.equal(plan.rows[2].r,19);
    assert.deepEqual(plan.rows[0].roads.map(r=>r.name),['北关']);
    for(const r of plan.rows) for (const road of r.roads)
      assert.ok(sc.level.line.lanes.some(l=>l.name===road.name && w.incoming.has(l.id)));
    const hire=plan.rows.find(r=>r.mark==='bow').pay[0];
    assert.match(hire.reason,/缺林卫雇佣令.*北关哨所/);
    l.choose(hire.i);
    assert.equal(l.choice().deployment,plan);
    assert.equal(l.placements().length,0);
    assert.equal(state.wallet.gold,74);
    l.choose(0);
    assert.equal(state.wallet.gold,44);
    l.point('post1');
    const fork=l.choice().deployment;
    assert.deepEqual(fork.rows.map(r=>[r.name,...r.pay.map(p=>p.i)]),[['速射轮弩',0,1],['破阵弩',2,3]]);
    assert.match(fork.material.reason,/缺琥珀晶.*晶矿/);
    l.choose(3);
    assert.equal(l.choice().deployment,fork);
    assert.equal(l.placements()[0].lv,0);
    l.cancel();
    for(let i=0;i<3;i++)bag.give('amber');
    l.point('post1');
    l.choose(3);
    const bow=l.placements()[0];
    assert.ok(bow.def.shoots.pierce);
    assert.equal(bow.def.parts,fork.rows[1].parts);
    assert.equal(bag.count('amber'),0);
    assert.equal(state.wallet.gold,44);
    l.point('post1');
    const refund=l.choice().deployment.remove;
    assert.equal(refund.back,15);
    l.choose(refund.i);
    assert.ok(l.choice().deployment.confirm);
    l.cancel();
    assert.equal(l.placements()[0],bow);
    l.point('post1');l.choose(refund.i);l.choose(refund.i);
    assert.equal(l.placements().length,0);
    assert.equal(state.wallet.gold,59);
  } finally {close(sc)}
});

test('先摆空地再摆哨位也算间距，同一个落点容得下弩但容不下拒马',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try {
    run(sc,.18);
    const l=mod(sc,'line'), {wallet}=sc.world.state;
    const at=sc.level.spots.find(p=>p.id==='post1').at;
    const offset=x=>[at[0]+x,at[1],at[2]];
    const first=l.buildAt(offset(1),'turret');
    assert.ok(first);
    l.point('post1');
    assert.match(l.choice().deployment.rows[0].pay[0].reason,/太近/);
    l.choose(0);
    assert.equal(wallet.gold,44);
    l.cancel();
    assert.ok(!l.build('post1','turret'));
    assert.ok(l.remove(first.id));
    assert.ok(l.build('post1','turret'));
    assert.equal(l.ground(offset(1)).ok,false);
    const a=[0,sc.level.groundAt(0,7),7];
    wallet.gold=100;
    const tower=l.buildAt(a,'turret');
    assert.ok(tower);
    const next=[1.5,a[1],7];
    assert.ok(l.ground(next).ok);
    l.pointGround(next);
    const rows=l.choice().deployment.rows;
    assert.match(rows[1].pay[0].reason,/太近/);
    assert.equal(rows[0].pay[0].reason,'');
    l.choose(1);l.choose(0);
    assert.equal(wallet.gold,40);
  } finally {close(sc)}
});

test('野外不误开战，回营沿原路过桥，取消、引路、原地开战三者分开',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try {
    run(sc,.18);
    const w=mod(sc,'waves'),{places,focus}=sc.level.waves.watch;
    const pos=[-56,sc.level.groundAt(-56,0),0];
    assert.deepEqual(homeTrail(places,pos,focus),[[-50,-6],[-34,-22],[-28,-28],focus]);
    assert.deepEqual(homeTrail(places,[-38,2,-18],focus),[[-34,-22],[-28,-28],focus]);
    sc.ch.teleport(pos,0);
    const settled=[...sc.ch.feet];
    w.extra().press();
    assert.match(w.choice().title,/56 米/);
    w.cancel();
    assert.equal(w.readout().wave,0);
    w.extra().press();
    assert.deepEqual(w.choose(0),{guideHome:true});
    assert.equal(w.hour,'day');
    assert.deepEqual(sc.ch.feet,settled);
    w.visit(true);
    assert.equal(w.extra(),null);
    w.visit(false);
    w.requestCall();w.choose(1);
    assert.equal(w.readout().wave,1);
    assert.deepEqual(sc.ch.feet,settled);
    assert.equal(w.choice(),null);
  } finally {close(sc)}
});

test('改造换实物，一根轴转动，拆掉时释放旧模型并保留独立飞行的箭，原位重建不继承旧外观',()=>{
  const buildings=spec.line.builds;
  const scene=new Group();
  let shapes=[];
  const tick=addModMeshes(scene,[{id:'line',shapes:()=>shapes}],null,{trails:true});
  for(const d of buildings){
    for(const u of d.upgrades[0].pick || [d.upgrades[0]]) {
      const s={id:'tower',type:'parts',parts:d.parts,rank:0,at:[0,0,0],ranged:!!d.shoots,aim:.55};
      shapes=[s];tick([0,0,0]);
      const old=scene.children[0];
      let freed=false;
      old.userData.thing.mats[0].addEventListener('dispose',()=>{freed=true;});
      s.rank=1;s.parts=u.parts;
      if(d.shoots){s.flash=.6;}
      tick([0,0,0]);
      const group=scene.children[0];
      assert.ok(freed);
      assert.equal(group.userData.fort,u.parts);
      assert.ok(u.parts.length>d.parts.length);
      assert.equal(group.userData.thing.aims.length,d.shoots?1:0);
      if(d.shoots){
        assert.ok(group.userData.tip.z>0);
        assert.equal(group.userData.bolt,undefined, 'no beam to an intended victim');
        assert.ok(group.userData.thing.aims[0].position.z < 0, 'recoil on release');
      }
      shapes=[];tick([0,0,0]);
      assert.equal(scene.children.length,0);
    }
  }
});

test('外圈每条支路可双向通行，城门可穿过，城墙能沿楼梯登上',()=>{
  const level=buildLevel(spec), phys=createPhysics(R,level);
  const hero=createCharacter(phys,{pos:level.spawn,yaw:level.spawnYaw,tune:level.move||{}});
  const {nodes,links}=level.waves.watch.trails;
  const failures=[];
  function walk([x,z],points,name) {
    hero.teleport([x,level.groundAt(x,z)+.05,z],0);
    for(const [a,b] of points) {
      let n=0;
      for(;n<700;n++){
        const dx=a-hero.feet[0],dz=b-hero.feet[2],d=Math.hypot(dx,dz);
        if(d<1.25) break;
        phys.step(1/60);
        hero.step({move:[dx/d,dz/d],sprint:true},1/60);
      }
      if(n===700){failures.push([name,a,b,...hero.feet.map(c=>+c.toFixed(2))]);break;}
    }
  }
  try {
    for(const [a,b] of links)for(const [i,j] of [[a,b],[b,a]])walk(nodes[i],[nodes[j]],i+'→'+j);
    walk([58.3,-45],[[58.3,-53]],'pier');
    assert.ok(hero.feet[1]>=1.6);
    walk([26,-109],[[25,-115]],'stair shoulder');
    walk([25,-115],[[10,-115]],'stairs');
    assert.deepEqual(failures,[]);
    assert.ok(hero.feet[1]>18);
  }finally{phys.world.free();}
});

test('从渡口可选跨海或内陆，从霜松谷到关口无需绕营地。旗点排除水面、城镇和地图外',()=>{
  const l=buildLevel(spec),g=l.waves.watch.trails, n=g.nodes;
  assert.deepEqual(fieldTrail(g,n.port,n.light),[n.jetty,n.strand,n.light]);
  const inland=[...fieldTrail(g,n.port,n.bend),...fieldTrail(g,n.bend,n.fort)];
  assert.ok(inland.includes(n.pass) && !inland.includes(n.camp) && !inland.includes(n.jetty));
  assert.ok(!fieldTrail(g,n.pine,n.fort).includes(n.camp));
  assert.deepEqual(fieldTrail(g,[52,-62],n.port),[n.jetty,n.port]);
  assert.deepEqual(fieldTrail(g,[-38,-18],n.camp),[n.bank,n.grass,n.camp]);
  for(const p of [[52,-63],n.mill,n.fort,n.pine])assert.ok(canMark(l,p));
  for(const p of [[42,-63],[106,3],[-120,-75]])assert.ok(!canMark(l,p));
});


test('首访点火才能往返。只带跟随者，留守和等候不动。开战禁用，次日保留驿火',()=>{
  const sc=makeScene(R,spec,{combat:true});
  const t=mod(sc,'things'),w=mod(sc,'waves'),pets=mod(sc,'pets');
  const [base,light,star]=sc.level.waves.watch.beacons;
  const land=b=>[b.land[0],sc.level.groundAt(...b.land),b.land[1]];
  const arrive=b=>{sc.ch.teleport(land(b),0);run(sc,.08);};
  try{
    arrive(base);use(sc);
    assert.deepEqual(t.choice()?.options,[]);
    t.cancel();
    pets.adopt('sprig');pets.adopt('agate');run(sc,.2);
    const friend=pets.actor('sprig'),other=pets.actor('agate');
    const post=sc.level.spots.find(s=>s.id==='post2');
    pets.deployables().find(p=>p.id==='agate').station(post,()=>{});
    arrive(light);
    assert.equal(t.act(),'点亮驿火');
    use(sc);
    assert.deepEqual(t.readout().lit,[base.id,light.id]);
    use(sc);
    assert.equal(t.choice().options.length,1);
    const gold=sc.world.state.wallet.gold;
    t.choose(0);run(sc,.12);
    const near=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2])<2.4;
    assert.ok(near(sc.ch.feet,land(base)) && near(friend.ch.feet,sc.ch.feet));
    assert.ok(near(other.ch.feet,post.at));
    assert.equal(sc.world.state.wallet.gold,gold);
    pets.useGallery(true);pets.open();pets.browse(0);
    const stay=pets.choice().options.findIndex(o=>o.name==='留在原地');
    assert.ok(stay>=0);pets.choose(stay);
    const feet=[...friend.ch.feet];
    use(sc);t.choose(0);run(sc,.15);
    assert.ok(near(sc.ch.feet,land(light)) && near(friend.ch.feet,feet));
    const save=cleanMeta(JSON.parse(JSON.stringify(sc.world.meta())),{items:sc.world.items}).meta;
    assert.equal(nextRun(save,spec,{rest:true}).meta.flags[light.id],true);
    assert.ok(!nextRun(save,spec,{rest:true}).meta.flags[star.id]);
    assert.ok(!nextRun(save,spec,{to:workshop()}).meta.flags[light.id]);
    arrive(base);
    const signal=()=>t.shapes().find(x=>x.id===base.id);
    assert.equal(t.act(),'借火远行');
    assert.ok(!signal().resting);
    use(sc);assert.equal(t.choice().options.length,1);
    // Even a previously open route closes when fighting starts.
    assert.ok(w.call());
    assert.equal(t.choice().options.length,0);
    t.choose(0);assert.ok(near(sc.ch.feet,land(base)));
    t.cancel();use(sc);
    assert.ok(signal().lit && signal().resting);
    assert.notEqual(t.act(),'借火远行');
    assert.equal(t.choice(),null);
    assert.ok(near(sc.ch.feet,land(base)));
  }finally{close(sc);}
});

test('远林沿用原有实例，往返只切换网格，切到近处或俯视可恢复',()=>{
  const root=new Group(),geometry=new SphereGeometry(1,32,24);
  const source=new InstancedMesh(geometry,new MeshLambertMaterial(),12);
  for(let i=0;i<12;i++) source.setMatrixAt(i,new Matrix4().makeTranslation(i%2?150:0,1,0));
  root.add(source);
  const broadleaf={geometry},batch={group:source};
  const frame=campArt({root,kit:{drawing:'cel',broadleaf},batches:new Map([[broadleaf,batch]])},
    buildLevel(spec),{frontier:{}});
  const near=batch.group.children.find(m=>m.boundingSphere.center.x<1);
  const view=(x,top=false)=>frame(new Vector3(x,4,0),.1,[x,2,0],top);
  view(0);
  assert.equal(near.geometry,geometry);
  assert.equal(near.count,6);
  view(65);const proxy=near.geometry;
  assert.ok(proxy.attributes.position.count<geometry.index.count);
  view(41);assert.equal(near.geometry,proxy);
  view(20);assert.equal(near.geometry,geometry);
  // The far copy is cheap enough to stay on the horizon, the same trees in every drawing.
  view(120);assert.ok(near.visible);assert.equal(near.geometry,proxy);
  view(120,true);assert.ok(near.visible);
  view(0);assert.equal(near.geometry,geometry);
  assert.equal(near.count,6);
});

test('背包多一把同类武器时轮盘可逐把选，快换绕完一圈，丢下的武器不在选项里',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try {
    run(sc,.2);
    const {world,cb}=sc;
    world.bag.give('axe',1);
    assert.deepEqual(Array.from({length:3},()=>world.equip.swapWeapon()),['field-bow','axe','camp-blade']);
    const wheel=createWheel();
    wheel.open(wheelOf(world));
    const melee=wheel.readout().slots.findIndex(s=>s.id==='melee');
    wheel.point(melee);
    wheel.point(melee);
    assert.equal(wheel.readout().pick.item,'axe');
    applyChoice(wheel.close(),{world,hero:cb.hero});
    run(sc,.2);
    assert.equal(cb.weapon,'cutlass');
    assert.ok(world.bag.count('camp-blade'));
    world.bag.take('field-bow',1);
    assert.equal(wheelOf(world).slots.find(s=>s.id==='gun').entries.length,0);
  } finally {close(sc);}
});

test('同类掉落分批绘制，转身、拾取、切白模再回来不残留也不重新建批',()=>{
  const scene=new Group(),camera=new PerspectiveCamera(60,1,.1,100);
  const batch=()=>scene.children.filter(m=>m.isInstancedMesh);
  let styled=true;
  const props=Array.from({length:35},(_,id)=>({id,type:'pickup',at:[0,0,-8],kind:'material'}));
  props.push({id:36,type:'pickup',at:[0,0,8],kind:'material'});
  const update=addModMeshes(scene,[{id:'items',shapes:()=>props}],null,{trails:{frontier:true},styled:()=>styled});
  function draw(yaw=0){
    camera.rotation.y=yaw;camera.updateMatrixWorld();
    update([0,0,0],null,.016,false,camera);
    return batch().filter(m=>m.visible).map(m=>m.count);
  }
  assert.deepEqual(draw(),[32,3]);
  const ids=batch().map(m=>m.id);
  assert.deepEqual(draw(Math.PI),[1]);
  props.pop();
  assert.deepEqual(draw(Math.PI),[]);
  props.splice(1);
  styled=false;
  assert.deepEqual(draw(),[]);
  assert.equal(scene.children.filter(m=>m.visible).length,1);
  styled=true;
  assert.deepEqual(draw(),[1]);
  assert.equal(scene.children.filter(m=>m.visible).length,1);
  assert.deepEqual(batch().map(m=>m.id),ids);
});

test('林区往返只建近处实例，退出释放实例缓冲，重进保留位置和配色',()=>{
  const root=new Group(),geo=new SphereGeometry(1,32,24),mat=new MeshLambertMaterial();
  const source=new InstancedMesh(geo,mat,30),xf=new Matrix4();
  for(let i=0;i<30;i++){
    source.setMatrixAt(i,xf.makeTranslation(i<15 ? i : i+220,0,0));
    source.setColorAt(i,mat.color);
  }
  root.add(source);
  const batch={group:source};
  const entry={stream:true,root,batches:new Map([[geo,batch]])};
  districtProps(entry);
  const tiles=batch.group.children;
  assert.equal(tiles.length,0);
  let freed=0;
  for(const x of [0,252,0,252,0]){
    entry.districts(new Vector3(x,0,0),65);
    assert.equal(tiles.reduce((n,t)=>n+t.count,0),15);
    for(const tile of tiles){
      assert.ok(tile.instanceColor);
      assert.equal(tile.geometry,geo);
      tile.addEventListener('dispose',()=>freed++);
      for(let i=0;i<tile.count;i++){
        tile.getMatrixAt(i,xf);
        assert.ok(Math.abs(xf.elements[12]-x)<20);
      }
    }
  }
  assert.ok(freed>=4);
  entry.districts(new Vector3(-900,0,0),65);
  assert.equal(tiles.length,0);
});

test('灯庭的铺地向上，火舌根部不动。营帐与白模用同一处位置',()=>{
  const level=buildLevel(spec);
  const [x,z]=level.line.guard.at;
  const court=fireCourt(level,x,level.groundAt(x,z),z);
  assert.ok(court.attributes.normal.getY(0)>.9);
  const fire=hearthFire();
  const p=fire.mesh.geometry.attributes.position;
  const before=p.array.slice();
  fire.step(.431,.45);
  assert.deepEqual(p.array.slice(0,18),before.slice(0,18));
  assert.notDeepEqual(p.array,before);
  const entry={root:new Group(),replacements:new Set()};
  campArt(entry,level,spec.presentation.trails)(new Vector3(8,4,3),.1,[8,2,3],false);
  for(const id of spec.presentation.trails.tents){
    const solid=level.solids.find(s=>s.id===id);
    assert.ok(entry.replacements.has(solid));
    const model=entry.root.children.find(m=>m.position.equals(new Vector3(...solid.at)));
    assert.ok(model?.visible);
    assert.equal(model.rotation.y,solid.yaw);
  }
  for(const geo of [court,fire.mesh.geometry,cabinTrim(0),caravanTent(1),signalLamp()]){
    assert.ok(geo.attributes.position.array.every(Number.isFinite));
    assert.equal(geo.attributes.color.count,geo.attributes.position.count);
  }
});

test('守夜弩车随装填拉栓，切回白模不带挂件，变装不改弹道出口',()=>{
  const tower=spec.line.builds.find(b=>b.id==='turret');
  const muzzle=Object.freeze([...tower.shoots.muzzle]);
  const shape={id:'post',type:'parts',parts:tower.parts,at:[0,0,0],muzzle,
    hp:30,hpMax:30,aim:.48,load:0,ranged:true,rank:0};
  const scene=new Group();
  let styled=true;
  const frame=addModMeshes(scene,[{id:'line',shapes:()=>[shape]}],null,
    {trails:spec.presentation.trails,styled:()=>styled});
  const arm=()=>{
    frame([0,0,0]);
    return scene.children.find(m=>m.userData.fort).userData.thing.aims[0];
  };
  const first=arm();
  const z=first.children[0].position.z;
  shape.load=1;
  assert.ok(arm().children[0].position.z<z);
  assert.equal(first.rotation.y,shape.aim);
  styled=false;
  assert.equal(arm().children.length,0);
  styled=true;
  assert.equal(arm().children.length,1);
  assert.deepEqual(shape.muzzle,tower.shoots.muzzle);
});

test('敌人蓄力和扑咬只动挂点，破盾和倒地碎片共用有上限的批次',()=>{
  const scene=new Group(),fx=fragments(scene);
  for(let i=0;i<30;i++)fx.burst([i,0,0],1,i%2?'ward':'shell');
  fx.step(.1,true);
  const [batch]=scene.children;
  assert.ok(batch.visible && batch.geometry.drawRange.count<=128*12);
  assert.ok(batch.geometry.attributes.position.array.every(Number.isFinite));
  fx.step(1,true);
  assert.equal(batch.visible,false);
  fx.burst([0,0,0],1,'wood');
  fx.step(.01,false);
  assert.equal(batch.visible,false);
  const fit=raiders();
  const sizes=new Set();
  for(const key of ['kind5','kind6','shell','monarch']){
    const def=spec.foeKinds[key],lift=new Group(),m={made:true,rig:{lift}};
    const body=spec.bodies[def.body];
    const f={hp:10,def,lane:{},gnawT:.94,steerOut:{gnaw:true}};
    const step=fit({f,body,m});
    step(true,.016,false,0);
    sizes.add(lift.children[0].geometry.attributes.position.count);
    assert.ok(lift.position.z<0);
    f.gnawT=0;
    step(true,.016,false,0);
    assert.ok(lift.position.z>0);
    step(false,.016,true,0);
    assert.equal(lift.children[0].visible,false);
    assert.equal(lift.position.z,0);
    assert.equal(f.hp,10);
    assert.equal(fit({f:{...f,pet:true},body,m}),null);
  }
  assert.equal(sizes.size,4);
});

test('青篷车谢礼每档一次。领取后熄掉提示，读档和下一个自由守夜均不重发',()=>{
  const meta={stats:{cycle:3}};
  const id=spec.waves.watch.reunion;
  function visit(meta,first){
    const sc=makeScene(R,spec,{combat:true,meta});
    try{
      const w=mod(sc,'waves'), things=mod(sc,'things');
      const [x,y,z]=sc.level.spots.find(p=>p.id===id).at;
      sc.ch.teleport([x+.6,y,z],0);run(sc,.15);
      assert.equal(things.readout().opened.includes(id),!first);
      const count=item=>sc.world.bag.count(item);
      assert.equal(count('seal'),first?0:1);
      assert.equal(w.chips().some(c=>c.text.includes('地图选商队谢礼')),first);
      use(sc);
      if(first)collect(things,id);
      assert.equal(count('seal'),1);
      assert.ok(things.readout().opened.includes(id));
      assert.ok(!w.chips().some(c=>c.text.includes('地图选商队谢礼')));
      return cleanMeta(JSON.parse(JSON.stringify(sc.world.meta())),{items:sc.world.items}).meta;
    }finally{close(sc);}
  }
  const saved=visit(meta,true);
  const reloaded=visit(saved,false);
  reloaded.world[spec.name].chests['cache-3']='day:3';
  const next=nextRun(reloaded,spec,{rest:true}).meta;
  assert.ok(!next.world[spec.name].chests['cache-3']);
  visit(next,false);
  assert.ok(!nextRun(reloaded,spec,{to:spec}).meta.world?.[spec.name]?.chests?.[id]);
});

test('营地整理保留朝向、等级和花费。无效位置不扣款不清场，守夜锁定搬移',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try{
    run(sc,.18);
    const l=mod(sc,'line'),w=mod(sc,'waves');
    l.point('post5');l.order('turn');
    const yaw=l.choice().deployment.yaw;
    l.choose(1);
    const [t]=l.placements();
    assert.equal(t.yaw,yaw);
    assert.ok(l.upgrade(t.id));
    const gold=sc.world.state.wallet.gold,paid=t.paid;
    l.point('post5');l.order('move');
    assert.ok(l.moving);
    assert.match(l.order('land',l.ground([0,2,0])),/太近/);
    assert.ok(l.moving);
    assert.equal(t.spot,'post5');
    l.order('turn');
    const dest=l.ground([0,2,6]);
    assert.ok(dest.ok,dest.word);
    assert.equal(l.order('land',dest),undefined);
    assert.equal(t.lv,1);assert.equal(t.paid,paid);
    assert.equal(gold,sc.world.state.wallet.gold);
    assert.equal(l.moving,null);
    assert.equal(t.yaw,dest.yaw);assert.notEqual(t.yaw,yaw);
    assert.equal(l.shapes().find(s=>s.id===t.id).yaw,t.yaw);
    const cover=[...sc.cb.projectileTargets].find(k=>k.id===t.id);
    assert.deepEqual(cover.at,t.at);assert.equal(cover.yaw,t.yaw);
    assert.equal(cover.span[0],2.2);
    l.point(t.id);l.order('move');
    assert.equal(l.ground(t.at).ok,true,'自己仍占着的地方也能转向');
    l.order('cancel');
    // The same input after dark cannot move the structure out of danger.
    w.call();l.point(t.id);l.order('move');assert.equal(l.moving,null);
    l.cancel();
  } finally {close(sc);}
});

test('开盖、挑一件、存回、关箱和次日补给。背包装满不落地也不吞物品',()=>{
  const id='area-0-0-provisions';
  let meta;
  for (let pass=0;pass<3;pass++){
    const sc=makeScene(R,spec,{combat:true,meta});
    try{
      const things=mod(sc,'things'),b=sc.world.bag;
      const {at:[x,y,z]}=sc.level.spots.find(p=>p.id===id);
      sc.ch.teleport([x+1.25,y,z],0);run(sc,.18);use(sc);
      const c=things.chest(id);
      assert.ok(c);
      if(!pass){
        const initial=c.list().map(d=>d.item);
        assert.ok(initial.includes('tonic'));
        assert.equal(b.count('tonic'),0);
        assert.equal(c.put('field-bow',-1),false);
        assert.ok(c.put('field-bow',1));
        const d=c.list().find(x=>x.item==='tonic');
        const n=d.n || 1;
        assert.ok(c.take(d,1));
        assert.equal(b.count('tonic'),1);
        use(sc);
        const rows=things.chest(id).list();
        assert.equal(rows.find(x=>x.item==='tonic')?.n || 0,n-1);
        assert.ok(b.give('field-bow',b.free()));
        const a=rows.find(d=>d.item==='amber');
        assert.equal(c.take(a,1),null);
        assert.ok(c.list().includes(a));
        assert.ok(b.take('field-bow',b.count('field-bow')));
        assert.ok(!things.readout().pickups.some(k=>k.startsWith(id)));
      } else {
        assert.equal(b.count('field-bow'),0,'寄存的初始武器不能补发');
        assert.equal(c.list().filter(d=>d.stored).length,1);
        const count=c.list().filter(d=>d.item==='tonic').reduce((n,d)=>n+(d.n || 1),0);
        assert.equal(count,(sc.level.spots.find(p=>p.id===id).drops.find(d=>d.item==='tonic').n || 1)-(pass===1?1:0));
        if(pass===2) {
          assert.ok(c.take(c.list().find(d=>d.stored),1));
          assert.equal(b.count('field-bow'),1);
        }
      }
      meta=structuredClone(sc.world.meta());
      if(pass===1)meta=nextRun(meta,spec,{rest:true}).meta;
    }finally{close(sc)}
  }
});

test('回营只收尚未拾取的战利品。金币同率结算，装不下的仍可找回',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try {
    const ground=sc.world.kept().ground;
    const at=[4,0,1];
    ground.push({at,id:'owned',item:'tonic',n:3},{at,id:'untouched',spoil:true,item:'amber',n:2},
      {at,id:'cash',spoil:true,gold:11});
    const save=()=>nextRun(sc.world.meta(),spec,{rest:true});
    const auto=save();
    assert.equal(auto.meta.bag.find(s=>s.item==='amber').n,2);
    assert.ok(!auto.meta.bag.some(s=>s.item==='tonic'));
    assert.ok(!auto.meta.world[spec.name].ground?.length);
    assert.equal(ground.length,3);
    ground.pop();
    sc.world.state.wallet.gold+=11;
    assert.deepEqual(save(),auto);
    assert.ok(sc.world.bag.give('field-bow',sc.world.bag.free()));
    const m=save().meta;
    assert.deepEqual(m.world[spec.name].ground.map(p=>[p.at,p.item,p.n]),[[at,'amber',2]]);
    assert.ok(!m.bag.some(p=>p.item==='amber'));
    assert.ok(!nextRun(sc.world.meta(),spec,{to:spec}).meta.world[spec.name]?.ground?.length);
  } finally{close(sc);}
});

test('从波间布防到下一夜，搬过的拒马保留真实方位与升级，原位不被占用',()=>{
  const custom=structuredClone(spec);
  custom.waves.watch.chapters[0].table=custom.waves.watch.chapters[0].table.slice(0,2);
  custom.waves.watch.chapters[0].table.forEach(t=>t.budget=1);
  const sc=makeScene(R,custom,{combat:true});
  let saved,old;
  try{
    const w=mod(sc,'waves'),l=mod(sc,'line');
    run(sc,.2);
    assert.ok(l.build('post1','turret'));
    assert.ok(w.call());
    for(let i=0;i<80 && !w.intermission;i++)run(sc,.5);
    assert.ok(w.intermission);
    assert.ok(l.build('post5','barricade'));
    const t=l.placer.onSpot('post5');
    assert.ok(t);
    assert.ok(l.upgrade(t.id));
    l.point('post5');l.order('move');l.order('turn');
    const at=[0,sc.level.groundAt(0,-6),-6];
    assert.equal(l.order('land',l.ground(at)),undefined);
    old={at:t.at,yaw:t.yaw,lv:t.lv,paid:t.paid};
    assert.equal(t.spot,null);
    assert.notEqual(old.yaw,0);
    assert.ok(w.call());
    for(let i=0;i<80 && !w.held;i++)run(sc,.5);
    assert.ok(w.held);
    saved=nextRun(sc.world.meta(),custom,{rest:true}).meta;
  }finally{close(sc);}
  const other=makeScene(R,custom,{combat:true,meta:saved});
  try{
    const l=mod(other,'line');
    const t=l.placements().find(t=>t.def.span);
    assert.ok(t);
    assert.deepEqual({at:t.at,yaw:t.yaw,lv:t.lv,paid:t.paid},old);
    assert.equal(l.placer.onSpot('post5'),null);
  }finally{close(other);}
});

test('守住后不离场也能发现、打晕、收服和下令。留场不重开守夜，战报和次日存档各记一份',()=>{
  // Keep a real wave, the night-end event, equipment, visibility and physical hits.
  const one=structuredClone(spec);
  one.waves.watch.chapters[0].table.splice(1);
  one.waves.watch.chapters[0].table[0].budget=1;
  const sc=makeScene(R,one,{combat:true});
  const id='wild-kind3';
  let saved;
  try{
    const w=mod(sc,'waves'),l=mod(sc,'line'),p=mod(sc,'pets'),field=mod(sc,'field'),hunter=mod(sc,'catch');
    const f=sc.cb.foes.find(o=>o.id===id);
    run(sc,.2);
    assert.ok(w.canExplore() && f.obscured);
    assert.ok(l.build('post1','turret'));
    assert.ok(w.call());
    assert.equal(w.canExplore(),false);
    field.open();assert.ok(field.buy('fire'));field.choose(2);
    assert.equal(field.armed,'fire');
    for(let i=0;i<80 && !w.held;i++)run(sc,.5);
    assert.ok(w.held && w.canExplore() && !w.waitingForCall());
    assert.equal(field.armed,null);
    assert.equal(sc.world.bag.count('fire-scroll'),1);
    assert.equal(l.canDispatch,false);
    assert.equal(w.call(),null);
    assert.equal(w.extra(),null);
    assert.ok(f.obscured);
    const report=p.summary();
    sc.modes.set('body');
    const people=mod(sc,'people'), driver=sc.level.spots.find(o=>o.ride);
    const [a,,b]=driver.at, cash=sc.world.state.wallet.gold;
    sc.ch.teleport([a-1.1,sc.level.groundAt(a-1.1,b-1.7),b-1.7],.56);
    run(sc,.2);
    assert.equal(people.act(),'驿站服务');
    use(sc);people.choose(0);run(sc,.25);
    assert.ok(sc.ch.feet[0]>90 && !w.canExplore());
    people.extra().press();run(sc,.25);
    assert.ok(sc.ch.feet[0]<12 && w.canExplore() && !w.waitingForCall());
    assert.equal(sc.world.state.wallet.gold,cash-driver.ride.cost);
    const [x,,z]=f.ch.feet;
    sc.ch.teleport([x,sc.level.groundAt(x,z+1.47),z+1.47],Math.PI);
    run(sc,.24);
    assert.equal(f.obscured,false);
    assert.equal(hunter.act(),'怎么捉');
    const closerBox={reach:()=>.2};
    assert.equal(fTarget([closerBox,hunter]),closerBox);
    use(sc);
    assert.equal(p.readout().roster.length,0);
    let hits=0;
    sc.cb.hero.hp=sc.cb.hero.hpMax; // the night before may have cost some: this is about the catch
    for(let i=0;i<70 && !f.dazed;i++){
      const frames=run(sc,.125,t=>{
        const dx=f.ch.feet[0]-sc.ch.feet[0],dz=f.ch.feet[2]-sc.ch.feet[2];
        const d=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
        return {attack:d<2.41 && i%3===0 && i%12!==9,guard:d<2.41 && i%12===9,lock:i===0 && t<.016,camYaw:yaw,centerYaw:yaw,
          view:'shoulder',move:d>1.4?[dx/d,dz/d]:[0,0]};
      });
      hits+=frames.flatMap(q=>q.events).filter(e=>e.type==='hit' && e.by==='hero' && e.to===id).length;
    }
    assert.ok(hits>0 && f.dazed>0);
    // the blow that felled it may have sent it a step off: up to it
    run(sc,.9,()=>{const dx=f.ch.feet[0]-sc.ch.feet[0],dz=f.ch.feet[2]-sc.ch.feet[2],d=Math.hypot(dx,dz);return {move:d>1.2?[dx/d,dz/d]:[0,0]};});
    assert.equal(hunter.act(),'开始收服');
    assert.equal(hunter.spot().name,f.name);
    assert.equal(hunter.candidate(),id);
    assert.equal(fTarget([closerBox,hunter]),hunter);
    const tool={priority:true};
    assert.equal(fTarget([hunter,tool]),tool);
    use(sc);tighten(sc);
    assert.ok(p.arrival);
    assert.equal(sc.cb.lock,null);
    p.choose(p.choice().options.findIndex(o=>o.name==='留在原地'));
    assert.ok(p.readout().roster[0].waiting);
    p.open();assert.ok(p.choice());p.cancel();
    assert.ok(p.recall(id));
    run(sc,.2);
    assert.deepEqual(p.summary(),report);
    assert.deepEqual(sc.world.state.crew.results,[]);
    const meta=nextRun(sc.world.meta(),one,{rest:true}).meta;
    saved=cleanMeta(JSON.parse(JSON.stringify(meta)),{items:sc.world.items}).meta;
  }finally{close(sc);}
  const next=makeScene(R,one,{combat:true,meta:saved});
  try{
    run(next,.15);
    assert.equal(next.level.cycle,1);
    assert.ok(mod(next,'waves').waitingForCall());
    assert.deepEqual(mod(next,'pets').readout().roster.map(r=>r.id),[id]);
    assert.ok(next.cb.foes.find(o=>o.id===id).gone);
  }finally{close(next);}
});

test('营地也是左攻右变：处决开局就会，其余升级点亮；背包页写变招的打法，换成长矛就写回按住松手',()=>{
  assert.equal(spec.turns,true);
  const sc=makeScene(R,spec,{combat:true});
  try{
    run(sc,.2);
    const g=mod(sc,'grow'),H=sc.cb.hero,page=()=>g.chains();
    const at=id=>page().list.find(c=>c.id===id);
    assert.ok(H.wpn.turns && page().turns);
    assert.ok(at('execute').lit);assert.equal(page().points,1);
    assert.deepEqual([at('sweep'),at('lift'),at('finish')].map(c=>c.how.join('')),['点点变招','点点点变招','点点点点变招']);
    // what the page says is what the keys do
    assert.equal(g.light('sweep'),'');assert.equal(page().points,0);
    assert.ok(g.light('lift'));
    const struck=n=>{
      const kinds=[];let seen=null,last=null,k=0,down=0,key;
      run(sc,3,()=>{
        const a=H.act;
        if(down>0){down--;return {[key]:true};}
        if(a!==last && a?.kind==='swing' && a.heavy)kinds.push(a.spec.name);
        last=a;
        if(k>n || a && (a.kind!=='swing' || a===seen || a.t<=a.spec.windup+a.spec.active))return {};
        seen=a;key=k++<n?'attack':'guard';down=2;
        return {[key]:true};
      });
      return kinds;
    };
    run(sc,1.5);
    assert.deepEqual(struck(2),[H.wpn.moves.h2.name]);
    run(sc,1.5);
    assert.deepEqual(struck(3),[H.wpn.moves.h1.name],'没点亮的退成重劈');
    // the one that was lit before it was given for nothing gives its point back
    sc.world.state.stats.chains=['execute'];assert.equal(page().points,1);
    sc.cb.setWeapon('spear');
    assert.ok(!page().turns);assert.ok(at('sweep').how.includes('松手'));
  }finally{close(sc);}
});

test('托管的主角也会变招：被盾弹开马上变招，不会一直拿轻招砍盾',()=>{
  const m=startMeta(spec),sc=makeScene(R,spec,{combat:true,meta:m});
  try{
    run(sc,.1);sc.world.bag.take('field-bow');
    sc.ch.teleport([0,sc.level.groundAt(0,4),4]);
    assert.ok(mod(sc,'waves').call());
    sc.modes.set('top');assert.ok(sc.modes.setAssist(true));
    let off=0,turned=0,was=null;
    for(let i=0;i<60*60 && turned<2;i++){
      const ev=run(sc,1/60).flatMap(q=>q.events),a=sc.cb.hero.act;
      if(a!==was && a?.kind==='parried')off++;was=a;
      turned+=ev.filter(e=>e.type==='turn').length;
    }
    assert.ok(off && turned>=2,off+' '+turned);
  }finally{close(sc);}
});
