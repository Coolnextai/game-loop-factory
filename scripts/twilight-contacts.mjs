// Use the same game data without a renderer. Track actual launches/contacts
// through three dawns, including the saved fortifications and companion.
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { workshop } from './daybreak.mjs';
import { twilight } from './twilight.mjs';
import { makeScene,run,shoot } from '../src/act/sim.js';
import { nextRun } from '../src/act/world.js';
import { outingsToday } from '../src/act/outings.js';
import { cleanMeta } from '../src/act/save.js';
await R.init();
const spec=twilight(workshop());
const route=Number(process.argv[2] || 0);
let meta,survivors;
for(let day=1;day<=3;day++){
  const sc=makeScene(R,spec,{combat:true,meta});
  try{
    const mod=id=>sc.mods.find(m=>m.id===id);
    const line=mod('line'),waves=mod('waves'),field=mod('field'),pets=mod('pets'),people=mod('people');
    const ground=(x,z)=>[x,sc.level.groundAt(x,z),z];
    const move=(x,z)=>{
        for(let i=0;i<65;i++){
            const dx=x-sc.ch.feet[0],dz=z-sc.ch.feet[2],d=Math.hypot(dx,dz);
            if(d<.17)break;
            run(sc,.05,()=>({move:[dx/d,dz/d]}));
        }
        run(sc,.13);
        assert.ok(Math.hypot(sc.ch.feet[0]-x,sc.ch.feet[2]-z)<.65,'walk '+sc.ch.feet+' to '+x+','+z);
    };
    const use=()=>run(sc,.1,t=>({talk:t<.03}));
    const pick=label=>{
        const i=people.choice()?.options.findIndex(o=>o.name.includes(label));
        assert.ok(i>=0,label);
        people.choose(i);
        run(sc,.3);
    };
    run(sc,.3);
    if(survivors)assert.deepEqual(line.readout().put.map(p=>[p.kind,p.at[0],p.at[2]]),survivors);
    // Route 5 pays for a working garden before hiring the first companion.
    // Sell produce once, keep the other batch, trade again next morning.
    if(route===5){
      const town=line.industry;
      assert.equal(town.stock.day,day);
      if(day===1)assert.ok(line.buildAt(ground(5,-4),'garden'));
      else assert.equal(town.stock.traded,day-1);
      assert.ok(town.sites[0].t);
      assert.equal(town.work('garden',0),undefined);
      if(day===1){
        assert.equal(town.ship(0),undefined);
        assert.equal(town.work('garden',0),undefined);
      }else if(day===2){
        assert.ok(line.buildAt(ground(-6,-5),'mill'));
        assert.equal(town.work('mill',0),undefined);
        assert.equal(town.ship(1),undefined);
      }else{
        assert.equal(town.stock.shifts,4);
        assert.ok(town.sites[1].t);
      }
      console.log('industry',town.stock);
    }
    if(day===1 || route>=3 && day===2){
        use();pick('往返');move(106,1.62);use();pick(day===1?'草灵':'岩兽');
        people.extra().press();run(sc,.3);
    }
    const pet=pets.readout().roster[0];
    assert.ok(pet && !pet.post);
    if(route>=3) {
      const trips=outingsToday(sc.level),things=mod('things');
      const site=trips.find(t=>t.id===(route===4?'nectar':'vein'));
      const current=()=>things.readout().outings.find(t=>t.id===site.id);
      const march=points=>{for(const q of points)move(...q);};
      if(site.trigger==='shoot'){
        march([[5.5,-.8],[3,-4.2],[0,-6.1],[0,-11],[0,-15]]);
        if(sc.cb.weapon!=='bow')assert.ok(sc.world.equip.put('field-bow'));
        for(const [index,[x,z]] of site.steps.entries()){
          shoot(sc,[x,sc.level.groundAt(x,z)+1.24,z],{after:1.28});
          assert.equal(current().progress,index+1);
          assert.ok(pets.readout().roster.every(p=>!p.target),'采矿不能触发伙伴追敌');
        }
        move(0,-21);
      }else{
        march([[5.5,-.8],[3,-4.2],[0,-5],[-6,-6],[-10,-10]]);
        for(const point of site.steps){
          move(...point);
          run(sc,1.14,t=>({jump:t<.06}));
        }
      }
      assert.ok(current().ready);
      move(...site.hide);
      const before=sc.world.bag.count(site.item);
      use();assert.equal(sc.world.bag.count(site.item),before+site.count);
      things.choose(0);run(sc,.5);
      assert.ok(pets.readout().roster.every(p=>Math.hypot(p.at[0]-sc.ch.feet[0],p.at[2]-sc.ch.feet[2])<4),'外出回营应同行');
      console.log('trip',day,site.id,site.steps,site.hide,site.item,sc.world.bag.count(site.item));
    }
    move(6.3,5.1);move(5.65,9.9);move(4.32,10.86);
    use();assert.equal(field.held?.id,'cut');
    move(1.6,10.65);use();assert.ok(!field.held);
    const rock=field.readout().cargo.find(q=>q.id==='cut').at;
    const path=sc.cb.nav.for(sc.ch.T).path(ground(rock[0],7),ground(rock[0],15));
    assert.ok(path.reached && path.points.some(p=>Math.abs(p[0]-rock[0])>.65));
    move(5.5,10.2);move(5.6,5.25);
    const perch=day===2?'spur-post':'north-ridge-post';
    const hits=new Set(),arrows=new Set(), counters={},slots=new Set();
    let maxRange=0, chase=0, largest=0;
    const currency=()=>sc.world.state.wallet.gold;
    function build(slot,type) {
      const taken=line.readout().put.some(b=>Math.hypot(b.at[0]-sc.level.spots.find(x=>x.id===slot).at[0],b.at[2]-sc.level.spots.find(x=>x.id===slot).at[2])<.4);
      if(!taken && currency()>=spec.line.builds.find(b=>b.id===type).cost && line.build(slot,type))slots.add(slot);
    }
    const defend=[
      ['post6','post1','post2','watch-5','watch-0','post7'],
      ['post3','post1','watch-3','post5','watch-2','post2'],
      ['post1','post3','post6','post2','watch-3','watch-5','post7']
    ][day-1];
    // The cut stone, water and freeze all go through inventory and contacts.
    if(!line.readout().put.some(p=>p.kind==="tar"))assert.ok(line.buildAt(ground(0,7.5),"tar"));
    assert.ok(field.buy('water'));
    field.open(true);field.choose(field.choice().options.findIndex(o=>o.mark==='water'));
    field.pointAt(ground(0,8.5));run(sc,.5);
    assert.ok(field.readout().pools.some(p=>p.kind==='ice'));
    for(let i=1;i<=3;i++){
      sc.modes.set('top');assert.ok(sc.modes.setAssist(true));
      const hold=(route+i+day)%3;
      if(hold===0 && line.readout().batteries.some(b=>b.hp>0 && perch===b.id+'-post')) {
        const friend=pets.readout().roster[0];
        if(friend.rest)run(sc,friend.rest+.25);
        if(pets.readout().roster[0].post!==perch)assert.ok(line.station(pet.id,perch));
        run(sc,.35);
        assert.ok(line.readout().batteries.some(b=>b.manned));
      }else if(pets.readout().roster[0].post) assert.ok(pets.recall(pet.id));
      if(day===1 && i===1)build('post1','turret');
      if(day===3 && i===1 && currency()>=20)line.buildAt(ground(0,4.1),'oil');
      for(const post of defend)build(post,'ballista');
      if(currency()>=30)build(day===1 && i===2?'post6':'post4','turret');
      console.log('start',day,i,currency(),[...slots],line.readout().put.map(p=>p.kind));assert.ok(waves.call());
      let j=0;
      for(;j<180 && !line.lost && !waves.intermission && !waves.held;j++){
        for(const frame of run(sc,.5)) {
          for(const e of [...frame.mods,...frame.events]){
            if(['pursue','crew','broken','salvo','siege-hit','rally','lower-lance','charge-hit','shieldBlock','rest','skill','shieldBreak'].includes(e.type))
              counters[e.type]=(counters[e.type] || 0)+1;
            if(e.type==='shoot' && e.by==='hero' && e.to){
              const f=sc.cb.foes.find(t=>t.id===e.to);
              maxRange=Math.max(maxRange,Math.round(Math.hypot(e.at[0]-f.ch.feet[0],e.at[2]-f.ch.feet[2])));
            }
            if(e.mod==='line' && e.type==='shot'){
              assert.ok(e.elapsed>0);
              hits.add(e.by);
              assert.ok(e.projectile && !arrows.has(e.projectile));
              arrows.add(e.projectile);
            }
          }
        }
        largest=Math.max(largest,line.threats.length);
        const partner=pets.readout().roster[0];
        if(partner.target && !partner.post)chase=Math.max(chase,Math.round(Math.hypot(partner.at[0]-sc.ch.feet[0],partner.at[2]-sc.ch.feet[2])));
        if(j%32===31)console.log('late',day,i,j,sc.ch.feet.map(Math.round),line.threats.map(f=>[f.type,f.li,f.ch.feet.map(Math.round),Math.round(f.hp),f.act?.kind]));
      }
      console.log('wave',day,i,j/2,'guard',line.readout().guard.hp,'cash',currency(),'held',waves.held,'post',pets.readout().roster[0].post,'fort',line.readout().put.length,'enemy',line.threats.map(f=>f.type));
      console.log('counts',JSON.stringify(counters),maxRange,chase,Array.from(hits),pets.readout().roster[0].hits);assert.ok(!line.lost && (i===3?waves.held:waves.intermission));
    }
    const friend=pets.readout().roster[0];
    survivors=line.readout().put.map(p=>[p.kind,p.at[0],p.at[2]]);
    console.log(JSON.stringify({route,day,stone:rock,counters,maxRange,chase,largest,guard:line.readout().guard.hp,companionHits:friend.hits,towersWithHits:[...hits],contacts:arrows.size}));
    assert.ok(friend.hits>0 && hits.size>=2);
    const saved=nextRun(sc.world.meta(),spec,{rest:true}).meta;
    meta=cleanMeta(JSON.parse(JSON.stringify(saved)),{items:sc.world.items}).meta;
    assert.equal(meta.stats.cycle,day);
  }finally{sc.cb.nav.dispose();sc.phys.world.free();}
}
