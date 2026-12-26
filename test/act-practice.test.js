import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import {makeScene,run,DT} from '../src/act/sim.js';
import {fAction} from '../src/act/mods/index.js';
import {observeActions} from '../src/act/performance.js';
import {rehearsal} from '../src/act/practice.js';

await R.init();
const read=name=>JSON.parse(fs.readFileSync(new URL('../src/act/levels/'+name+'.json',import.meta.url)));
const spec=read(read('gym').practice.hall);
function practice(t){
  const sc=makeScene(R,spec,{combat:true});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  const m=id=>sc.mods.find(k=>k.id===id);
  return {sc,line:m('line'),waves:m('waves'),field:m('field'),friend:()=>m('pets').readout().roster[0]};
}

test('训练场十五个分项有落点，演示在白模里收服、驻守、搬运、布弩、放元素，第一波后等人接手',t=>{
  assert.equal(spec.practice.lessons.length,15);
  for(const lesson of spec.practice.lessons)assert.ok(spec.views[lesson.view]);
  const {sc,line,waves,field,friend}=practice(t);
  const shown=[],hits=new Set(),walks=new Map(),effects=new Set(),chains=new Set();
  const cues=observeActions(sc,(key,by,p,more)=>{
    effects.add(key);
    if(key==='react' && more.via)chains.add(by);
    if(key==='track'){
      const path=walks.get(by)||[];
      path.push(p);walks.set(by,path);
    }
  },true);
  const player=rehearsal(spec.practice.demo,{...sc,overhead:()=>sc.modes.set('top'),
    narrate:s=>{if(s)shown.push(s.name);}});
  for(let i=0;i<4500 && player.active;i++){
    const input=player.step(DT)||{};
    cues.buildings();run(sc,DT,()=>input);cues.step();
    player.observe();
    for(const e of line.events)if(e.type==='shot'){
      assert.notEqual(e.to,'target','隔壁的训练靶不能吸走守路弩箭');
      hits.add(e.by);
    }
  }
  assert.equal(player.issue,null,shown.at(-1));
  assert.equal(shown.length,spec.practice.demo.length);
  assert.ok(!player.active && waves.intermission);
  assert.equal(friend().post,'left');
  assert.ok(friend().hits>0);
  assert.equal(hits.size,2);
  assert.ok(field.readout().pools.some(p=>p.kind==='ice'),'冰珠命中后重新冻住融化的水');
  const [x,,z]=field.readout().cargo.find(m=>m.id==='slab').at;
  const route=sc.cb.nav.for(sc.ch.T).path([x,0,z+3.2],[x,0,z-3.2]);
  assert.ok(route.reached && route.points.some(p=>Math.abs(p[0])>.65),'方石真的改变北路');
  assert.ok(z>8);
  assert.ok([...walks.values()].some(path=>path[0][2]>z+1 && path.at(-1)[2]<z-1 &&
    path.some(p=>Math.abs(p[2]-z)<.6 && Math.abs(p[0]-x)>.65)),'同一位来敌真的走到方石侧面，再进入防线');
  assert.deepEqual(chains,new Set(['water','thunder','ice']),'融化、导电和冰珠反应确实跨过两块地面');
  for(const key of ['bind','cast','fire','strike','stop','track'])assert.ok(effects.has(key),key);
  assert.ok(!effects.has('build'),'仅战斗反馈不启用完整演出');
  assert.deepEqual(line.placements().map(t=>t.def.id),['light','heavy','frost']);
  run(sc,4);
  assert.ok(waves.intermission);
  assert.ok(waves.call());
  run(sc,40);
  // The crossbow cart stands off where no tower reaches and wears the fire down: someone has to go and break it.
  const left=sc.cb.foes.filter(f=>f.wave && f.hp>0 && !f.gone && !f.dormant);
  assert.deepEqual(left.map(f=>f.type),['crew']);assert.ok(!waves.held && !line.lost);
  sc.cb.strike(left[0].id,{dmg:99},sc.ch.feet,'hero');run(sc,3);
  assert.ok(waves.held);
});

test('伙伴选新哨前留在原处，取消、选到弩位和方石上不丢岗，战斗中不能调动',t=>{
  const {sc,line,waves,field,friend}=practice(t);
  const post=id=>({spot:id,at:sc.level.spots.find(p=>p.id===id).at,name:id});
  run(sc,.3);
  run(sc,.1,t=>({talk:t<.04}));
  assert.ok(line.dispatch('flake'));
  const rock=field.readout().cargo.find(m=>m.id==='slab');
  assert.ok(line.order('land',{spot:'covered',at:rock.at,name:'石头'}));
  assert.ok(!friend().post);
  assert.ok(line.moving);
  line.order('land',post('left'));
  assert.equal(friend().post,'left');
  assert.ok(line.build('bow1','light'));
  const gold=sc.world.state.wallet.gold;
  assert.ok(line.dispatch('flake'));
  assert.ok(line.order('land',post('bow1')));
  assert.equal(friend().post,'left');
  line.order('cancel');
  assert.equal(friend().post,'left');
  assert.ok(line.dispatch('flake'));
  line.order('land',post('right'));
  assert.equal(friend().post,'right');
  assert.match(sc.mods.find(m=>m.id==='pets').chips().find(c=>c.id==='station').text,/right驻守/);
  assert.equal(sc.world.state.wallet.gold,gold);
  assert.ok(line.build('left','light'));
  assert.ok(waves.call());
  run(sc,.1);
  assert.equal(line.dispatch('flake'),false);
});

test('各分项一进场就能做提示里的操作，不用先回营拿装备',()=>{
  const actions={start:'捉住',block:'搬方石',water:'搬水箱',oil:'搬油箱',box:'打开训练补给箱',join:'捉住'};
  for(const {view} of spec.practice.lessons){
    const s=makeScene(R,spec,{combat:true,view});
    try{
      const mod=id=>s.mods.find(m=>m.id===id);
      run(s,.27);
      if(actions[view])assert.equal(fAction(s.mods),actions[view]);
      if(view==='range'){
        assert.equal(s.world.equip.spareWeapon(),'bow');
        const target=s.cb.foes.find(f=>f.id==='target').ch.feet;
        assert.ok(Math.abs(target[0]-s.ch.feet[0])<.1 && target[2]>s.ch.feet[2]);
      }
      if(view==='water'||view==='oil'){
        run(s,.1,t=>({talk:t<.04}));
        mod('field').open(false);
        run(s,.1);
        assert.deepEqual(mod('field').readout().pools.map(p=>p.kind),[view,view,view]);
      }
      if(view==='wall'||view==='line'){
        assert.ok(s.modes.set('top'));
        assert.ok(mod('line').build('bow1',view==='line'?'light':'palisade'));
      }
    }finally{
      s.cb.nav.dispose();
      s.phys.world.free();
    }
  }
});

test('拿掉待搬的石块，演示停在失败步骤。主动删掉搬运段仍可用原来的防线',()=>{
  const changed=structuredClone(spec);
  changed.field.cargo=changed.field.cargo.filter(c=>c.id!=='slab');
  for(const skip of [false,true]){
    const sc=makeScene(R,changed,{combat:true});
    try{
      const stand=spec.practice.demo.findIndex(s=>s.op==='station');
      const top=spec.practice.demo.findIndex(s=>s.op==='top');
      const steps=changed.practice.demo.filter((s,i)=>!skip || i<=stand || i>=top);
      const player=rehearsal(steps,{...sc,overhead:()=>sc.modes.set('top'),narrate(){}});
      const line=sc.mods.find(m=>m.id==='line');
      for(let i=0;i<1600 && player.active && line.placements().length<3;i++){
        const input=player.step(DT)||{};
        run(sc,DT,()=>input);
        player.observe();
      }
      if(skip){
        assert.equal(player.issue,null);
        assert.equal(line.placements().length,3);
      }else {
        assert.match(player.issue,/搬起路边石没有生效/);
        assert.equal(line.placements().length,0);
      }
    }finally{sc.cb.nav.dispose();sc.phys.world.free();}
  }
});
