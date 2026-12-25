// At the camp: a companion at a post walks about it, mends what stands there and brings in what fell; the one out with
// the hero brings it in too. And the towers stand high enough to loose over the wall.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {workshop} from '../scripts/daybreak.mjs';
import {twilight} from '../scripts/twilight.mjs';
import {makeScene,run} from '../src/act/sim.js';
import {startMeta} from '../src/act/world.js';
await R.init();
const spec=twilight(workshop());
function camp(fn,...duties){
  const m=startMeta(spec);m.wallet.gold=900;
  m.crew={seen:[],roster:duties.map((duty,i)=>({id:'p'+(i+1),type:['kind1','kind3'][i%2],duty}))};
  const s=makeScene(R,spec,{combat:true,meta:m}),mod=id=>s.mods.find(m=>m.id===id);
  try{
    for(const f of s.cb.foes)if(!f.pet)f.dormant=true;
    run(s,.1);return fn(s,mod('line'),mod('pets'),mod('things'));
  }finally{s.cb.nav.dispose();s.phys.world.free();}
}
const at=(s,x,z)=>[x,s.level.groundAt(x,z),z];
const flat=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const post=(s,l,id,x,z)=>{assert.ok(l.station(id,at(s,x,z)),'派到了');run(s,.2);};
const up=(s,f,x,z)=>{Object.assign(f,{dormant:false,gone:false});f.def={...f.def,speed:0};f.ch.collider.setEnabled(true);f.ch.teleport(at(s,x,z));};
function lay(s,t,x,z,id){ // what a fallen raider leaves
  const f=s.cb.foes.find(f=>!f.pet && f.def && s.level.foes.find(q=>q.id===f.id)?.loot==='embers' && !lay.used.has(f.id));
  lay.used.add(f.id);f.dormant=false;f.ch.teleport(at(s,x,z));f.hp=0;s.world.emit('foe-down',{id:f.id});f.gone=true;f.ch.collider.setEnabled(false);
  return t.spoils.at(-1);
}
lay.used=new Set();

test('驻守在点位附近来回走，不站桩，也不走远',()=>camp((s,l,p)=>{
  post(s,l,'p1',4.5,7.5);
  const a=s.cb.allies.find(f=>f.id==='ally:p1'),c=[4.5,0,7.5],seen=[];
  for(let i=0;i<40;i++){run(s,.5);seen.push([...a.ch.feet]);}
  assert.ok(seen.every(q=>flat(q,c)<6),'最远 '+Math.max(...seen.map(q=>flat(q,c))));
  const spots=new Set(seen.map(q=>Math.round(q[0]/2)+','+Math.round(q[2]/2)));
  assert.ok(spots.size>=4,'走过 '+spots.size+' 处');
},'patrol'));

test('驻守的自己修近处的建筑，修完回去接着走；另一头的不归它',()=>camp((s,l,p)=>{
  const near=l.buildAt(at(s,7.5,10.5),'turret'),far=l.buildAt(at(s,-10.5,-10.5),'turret');
  post(s,l,'p1',4.5,7.5);
  const [a,b]=['turret'].flatMap(k=>l.placements().filter(t=>t.base.id===k));
  assert.ok(near && far && a && b);
  a.hp=a.hpMax*.6;b.hp=b.hpMax*.6;
  const n=a.at[0]>0?a:b,o=n===a?b:a;
  run(s,45);
  assert.equal(n.hp,n.hpMax);assert.ok(o.hp<o.hpMax*.7);
},'patrol'));

test('打完以后，巡逻和驻守的分头把战利品捡回背包；还有来敌时不去',()=>camp((s,l,p,t)=>{
  post(s,l,'p1',4.5,7.5);
  const one=lay(s,t,9,13),two=lay(s,t,-9,-9);
  assert.ok(one && two);
  const have=()=>s.world.bag.count('amber')+s.world.bag.count('berry'),was=have();
  s.ch.teleport(at(s,0,4));
  const raider=s.cb.foes.find(f=>f.wave);
  up(s,raider,0,50);
  run(s,4);assert.equal(t.spoils.length,2,'来敌还在');
  raider.dormant=raider.gone=true;
  run(s,25);
  assert.equal(t.spoils.length,0);assert.equal(have(),was+2);
},'patrol','patrol'));

test('随身的伙伴顺手捡近处的战利品，叫它原地等就不捡',()=>camp((s,l,p,t)=>{
  s.ch.teleport(at(s,-4,-8));run(s,3);
  const [x,,z]=s.ch.feet,a=s.cb.allies[0];
  assert.ok(flat(a.ch.feet,s.ch.feet)<6);
  lay(s,t,x-6,z+1);
  run(s,8);
  assert.equal(t.spoils.length,0);
  lay(s,t,x+40,z);run(s,5);assert.equal(t.spoils.length,1,'太远的不去');
},'carry'));

test('弩和林卫站在台上，箭从墙头上过去',()=>camp((s,l)=>{
  l.wallRow(at(s,-6,12),at(s,6,12),'palisade');
  const wall=l.placements().filter(t=>t.base.id==='palisade'),top=t=>t.at[1]+Math.max(...t.def.parts.map(p=>p.at[1]+p.size[1]/2));
  for(const [id,x] of [['turret',-4.5],['ballista',1.5]]){
    l.buildAt(at(s,x,10.5),id);
    const b=l.placements().find(t=>t.base.id===id);
    assert.ok(b,id);
    const high=Math.max(...wall.map(top));
    for(const d of [b.def,...b.def.upgrades.flatMap(u=>u.pick || [u])])if(d.shoots?.muzzle)
      assert.ok(b.at[1]+d.shoots.muzzle[1]>high,`${d.name} 出箭口 ${(b.at[1]+d.shoots.muzzle[1]).toFixed(2)}，墙头 ${high.toFixed(2)}`);
  }
  // A bolt at one who has come within five metres of the wall still clears the stakes.
  const f=s.cb.foes.find(f=>f.wave),shots=[];
  up(s,f,-2,18);
  for(let i=0;i<360;i++){run(s,1/60);for(const ar of s.cb.arrows||[])if(ar.pos && Math.abs(ar.pos[2]-12)<.4)shots.push(ar.pos[1]);f.hp=f.hpMax;}
  if(shots.length)assert.ok(Math.min(...shots)>Math.min(...wall.map(t=>t.at[1]))+2,'过墙时离地 '+Math.min(...shots));
  else assert.fail('没有箭过墙');
}));

test('会飞的伙伴修完高台自己下来，不停在台顶',()=>{
  const m=startMeta(spec);m.wallet.gold=900;m.crew={seen:[],roster:[{id:'p1',type:'kind2',duty:'patrol'}]};
  for(const id of ['turret','ballista','longbow']){
    const s=makeScene(R,spec,{combat:true,meta:structuredClone(m)}),l=s.mods.find(m=>m.id==='line');
    try{
      for(const f of s.cb.foes)if(!f.pet)f.dormant=true;
      run(s,.1);if(id==='longbow')s.world.bag.give('ranger',1);
      assert.ok(l.buildAt(at(s,4.5,10.5),id),id);
      const b=l.placements().find(t=>t.base.id===id),a=s.cb.allies.find(f=>f.id==='ally:p1');
      b.hp=b.hpMax*.9;post(s,l,'p1',4.5,7.5);
      for(let i=0;i<40 && b.hp<b.hpMax;i++)run(s,.5);
      assert.equal(b.hp,b.hpMax,id);
      let left=false;
      for(let i=0;i<16 && !left;i++){run(s,.5);left=a.ch.feet[1]-s.level.groundAt(a.ch.feet[0],a.ch.feet[2])<1.5;}
      assert.ok(left,id+' 修完八秒还在台顶');
    }finally{s.cb.nav.dispose();s.phys.world.free();}
  }
});
