// What the weapon in the hand carries: a bow dipped in a scroll, a staff set to an element, and who minds which.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {workshop} from '../scripts/daybreak.mjs';
import {twilight} from '../scripts/twilight.mjs';
import {makeScene,run,shoot} from '../src/act/sim.js';
import {startMeta,campMorning} from '../src/act/world.js';
import {cleanMeta} from '../src/act/save.js';
import {checkLooks} from '../src/act/looks.js';
import {WEAPONS} from '../src/act/combat.js';

await R.init();
const spec=twilight(workshop());
const pack=(items,more={})=>{const m=startMeta(spec);m.bag.push(...Object.entries(items).map(([item,n])=>({item,n})));Object.assign(m.stats,more);return m;};
function start(fn,meta){
  const s=makeScene(R,spec,{combat:true,meta});
  try{run(s,.1);return fn(s,s.mods.find(m=>m.id==='field'));}
  finally{s.cb.nav.dispose();s.phys.world.free();}
}
const stand=(s,x,z)=>s.ch.teleport([x,s.level.groundAt(x,z)+.05,z]);
// Puts one foe in the open in front of the hero, awake and rooted there, the others out of the way.
function face(s,id,d=9){
  const f=s.cb.foes.find(o=>o.id===id || o.type===id);
  s.cb.testing={hero:true}; // the others may not spoil the aim
  stand(s,0,-24);
  f.ch.teleport([0,s.level.groundAt(0,-24+d)+.05,-24+d]);
  f.dormant=false;f.obscured=false;f.def={...f.def,speed:0,attacks:[],shot:null,pounce:null,recover:0};f.freeze=99;
  return f;
}
// The bow: raised, drawn to the full, let go. The staff: one press, no aim given.
function strike(s,f){
  const hp=f.hp, seen=[];let low=Infinity;
  s.cb.hero.hp=10;
  const tr=s.cb.hero.wpn.aim ? shoot(s,f,{after:.6}) : run(s,1.6,t=>{low=Math.min(low,s.cb.hero.stamina);return {view:'shoulder',camYaw:0,attack:t<.04};});
  seen.push(...tr.flatMap(q=>[...q.events,...q.mods]));
  return {lost:hp-f.hp,seen,low};
}
const pick=(field,name)=>{field.open(false);const i=field.choice().options.findIndex(o=>o.name===name);assert.ok(i>=0,name);field.choose(i);};

test('弓上附元素：一张卷轴六支，第一支射出才扣，用完自动续，没有了换回普通箭',()=>start((s,field)=>{
  const {bag,equip}=s.world;
  assert.ok(equip.put('field-bow'));run(s,.2);
  pick(field,'火箭');assert.equal(bag.count('fire-scroll'),2);
  assert.deepEqual(field.load,{key:'fire',name:'火箭',n:12,color:'#ff9148'});
  const spec0=WEAPONS.bow.combo[0].shot, spent=[];
  for(let i=0;i<13;i++){spent.push(s.cb.infuse(spec0).elem || null);}
  assert.equal(spent.filter(e=>e==='fire').length,12);assert.equal(spent[12],null);
  assert.equal(bag.count('fire-scroll'),0);assert.equal(field.load,null);
  field.open(false);assert.ok(field.choice().options.find(o=>o.name==='普通箭').on);
  field.choose(field.choice().options.findIndex(o=>o.name==='冰箭'));
  assert.match(field.choice().about,/没有凝冰卷轴/);
},pack({'fire-scroll':2})));

test('克制的翻倍，第一次克制说一句；别的照常。被托管时不动卷轴',()=>start((s,field)=>{
  assert.ok(s.world.equip.put('field-bow'));run(s,.2);
  pick(field,'水箭');
  const fire=face(s,'orchard-kind5-0'), a=strike(s,fire);
  assert.ok(Math.abs(a.lost-10)<.01,'水克火 '+a.lost);
  assert.ok(a.seen.some(e=>e.type==='field' && /水克火/.test(e.text || '')));
  assert.ok(field.readout().pools.some(p=>p.kind==='water'));
  s.cb.hero.plain=true;
  assert.equal(s.cb.infuse(WEAPONS.bow.combo[0].shot).elem,undefined);
  s.cb.hero.plain=false;
  const wind=face(s,'snow-kind6-0');fire.ch.teleport([30,s.level.groundAt(30,-30)+.05,-30]);
  assert.ok(Math.abs(strike(s,wind).lost-5)<.01);
},pack({'water-scroll':3})));

test('火会继续烧，冰会减速冻住，雷会跳到旁边一个',()=>start((s,field)=>{
  assert.ok(s.world.equip.put('field-bow'));run(s,.2);
  pick(field,'火箭');
  const f=face(s,'orchard-kind5-0');strike(s,f);
  const left=f.hp;run(s,2);assert.ok(f.hp<left-1,'还在烧');
  f.ch.teleport([30,s.level.groundAt(30,-30)+.05,-30]);
  pick(field,'冰箭');
  const w=face(s,'snow-kind6-0');w.freeze=0;strike(s,w);
  assert.ok(w.slowT>1 && w.slowBy<=.5);assert.ok(w.freeze>0);
  w.ch.teleport([34,s.level.groundAt(34,-30)+.05,-30]);
  pick(field,'雷箭');
  const a=face(s,'orchard-kind5-1'), b=face(s,'orchard-kind5-2');
  b.ch.teleport([3,s.level.groundAt(3,-15)+.05,-15]);
  const hp=b.hp;strike(s,a);assert.ok(b.hp<hp,'跳到旁边');
},pack({'fire-scroll':1,'ice-scroll':1,'thunder-scroll':1})));

test('法杖不耗卷轴只耗体力，落点波及旁边的，选过的元素第二天还在',()=>{
  const saved=start((s,field)=>{
    assert.ok(s.world.equip.put('staff'));run(s,.2);
    field.open(false);
    assert.deepEqual(field.choice().options.map(o=>o.name),['泼水','凝冰','引火','落雷']);
    field.choose(3);assert.deepEqual(field.load,{key:'thunder',name:'落雷',color:'#cba0ff'});
    const a=face(s,'elder-0-kind5-0'), b=face(s,'elder-0-kind5-1');
    b.ch.teleport([1.5,s.level.groundAt(1.5,-15)+.05,-15]);
    const wind=s.cb.hero.stamina, hp=b.hp, r=strike(s,a);
    assert.ok(r.lost>=3 && b.hp<hp,'波及');assert.ok(r.low<wind);
    pick(field,'凝冰');
    return cleanMeta(JSON.parse(JSON.stringify(s.world.meta())),{items:s.world.items}).meta;
  },pack({staff:1}));
  assert.equal(saved.bag.filter(b=>/scroll/.test(b.item)).length,0);
  start((s,field)=>assert.equal(field.load?.name,'凝冰'),campMorning(saved,spec,{forts:[]}));
});

test('体力不够放不出来，法杖打不到二十米外',()=>start((s)=>{
  assert.ok(s.world.equip.put('staff'));run(s,.2);
  const f=face(s,'orchard-kind5-0');
  s.cb.hero.stamina=1;s.cb.hero.staminaMax=2;
  const r=strike(s,f);assert.equal(r.lost,0);assert.ok(r.seen.some(e=>e.type==='dry' && e.spent));
  s.cb.hero.staminaMax=s.cb.hero.stamina=100;
  f.ch.teleport([0,s.level.groundAt(0,8)+.05,8]);
  assert.equal(strike(s,f).lost,0);
},pack({staff:1})));

test('法杖有样子，书契所做得出来',()=>{
  assert.deepEqual(checkLooks(spec.items,WEAPONS),[]);
  const make=spec.line.camp.builds.find(b=>b.id==='scribe').recipes.map(r=>r.make[0]);
  assert.ok(make.includes('staff'));
});

test('近战没有准星：挥剑、按住重击、贴着敌人举枪都不算瞄准；拉开了举枪才算',()=>start((s)=>{
  const hold=(d)=>{const f=face(s,'orchard-kind5-0',d);f.hp=f.hpMax=300;f.aware=true;for(const o of s.cb.foes)if(o!==f)o.obscured=true; // nobody else at the elbow
    let up=false;run(s,1,()=>{up=up || s.cb.readout().aiming;return {view:'shoulder',camYaw:0,attack:true,attackHeld:true};});run(s,.6);return up;};
  assert.equal(hold(1.7),false,'剑');
  s.world.bag.give('long-spear',1);assert.ok(s.world.equip.put('long-spear'));run(s,.2);
  assert.equal(hold(2),false,'枪，近身');
  assert.equal(hold(11),true,'枪，隔得远');
}));
