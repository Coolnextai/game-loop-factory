// The camp's companions: one goes with the hero, the rounds have a limit, the others live here.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {workshop} from '../scripts/daybreak.mjs';
import {twilight} from '../scripts/twilight.mjs';
import {makeScene,run} from '../src/act/sim.js';
import {startMeta,campMorning} from '../src/act/world.js';
import {cleanMeta} from '../src/act/save.js';
import {rollTraits,petStats,cleanCrew} from '../src/act/crew.js';

await R.init();
const spec=twilight(workshop());
const meta=(...types)=>{const m=startMeta(spec);m.crew={seen:[],roster:types.map((type,i)=>({id:'p'+i,type}))};return m;};
function start(fn,m){
  const s=makeScene(R,spec,{combat:true,meta:m});
  try{run(s,.1);const mod=Object.fromEntries(s.mods.map(x=>[x.id,x]));return fn(s,mod.pets,mod);}
  finally{s.cb.nav.dispose();s.phys.world.free();}
}
const saved=s=>cleanMeta(JSON.parse(JSON.stringify(s.world.meta())),{items:s.world.items}).meta;
const duties=s=>Object.fromEntries(s.world.state.crew.roster.map(r=>[r.id,r.duty]));
const stand=(s,x,z)=>s.ch.teleport([x,s.level.groundAt(x,z)+.05,z]);
const off=(a,b)=>Math.hypot(a.ch.feet[0]-b[0],a.ch.feet[2]-b[2]);

test('旧存档里带着一群的，只留一只随身，其余回窝；换随身要回营地',()=>{
  const kept=start((s,pets)=>{
    assert.deepEqual(duties(s),{p0:'carry',p1:'rest',p2:'rest'});
    assert.ok(!pets.actor('p0').gone && pets.actor('p1').gone && pets.actor('p2').gone);
    pets.open();pets.useGallery(true);pets.browse(1);
    const c=pets.choice(), take=c.options.findIndex(o=>o.name==='带上它');
    assert.ok(take>=0);assert.equal(c.collection.home.carry,1);
    stand(s,0,40);pets.choose(take);assert.equal(duties(s).p0,'carry','在野外不能换');
    stand(s,2,3);pets.choose(pets.choice().options.findIndex(o=>o.name==='带上它'));run(s,.1);
    assert.equal(Object.values(duties(s)).filter(d=>d==='carry').length,1);
    assert.equal(duties(s).p0,'rest');assert.ok(pets.actor('p0').gone);
    return saved(s);
  },meta('kind1','kind2','kind3'));
  start(s=>assert.equal(Object.values(duties(s)).filter(d=>d==='carry').length,1),kept);
});

test('巡逻有上限，绕着营地走，来敌靠近就打；倒了仍要走近救回，醒来接着巡逻',()=>start((s,pets,{waves})=>{
  assert.ok(pets.assign('p1','patrol') && pets.assign('p2','patrol'));
  assert.equal(pets.assign('p3','patrol'),false,'两只就满了');
  assert.equal(duties(s).p3,'rest');
  const a=pets.actor('p1'), from=[...a.ch.feet];
  stand(s,0,45);run(s,12);
  assert.ok(off(a,[0,0,0])<17,'不跟着主角走远');assert.ok(off(a,from)>3,'在走动');
  stand(s,2,3);waves.step(480);run(s,.1);
  const foe=s.cb.foes.find(f=>f.wave&&!f.dormant&&!f.gone);
  foe.ch.teleport([a.ch.feet[0]+7,s.level.groundAt(a.ch.feet[0]+7,a.ch.feet[2])+.1,a.ch.feet[2]]);
  const hp=foe.hp;run(s,3);assert.ok(foe.hp<hp,'巡逻的要出手');
  a.hp=0;run(s,.2);assert.ok(a.awaitRescue);
  stand(s,a.ch.feet[0]+1,a.ch.feet[2]);run(s,.1);pets.step(.02,{talkPressed:true});
  assert.ok(a.gone && !a.awaitRescue);
  pets.step(9,{});assert.ok(!a.gone && a.hp>0);assert.equal(duties(s).p1,'patrol');
},meta('kind1','kind2','kind3','kind4')));

test('收服时已有随身的，新来的送回营地；住满了收不了；第二天同种又有新的一只',()=>{
  const catchOne=(s,pets,f)=>{f.obscured=false;f.dazed=5;s.ch.teleport([f.ch.feet[0]+1,f.ch.feet[1]+.05,f.ch.feet[2]]);return pets.recruit(f,9);};
  const day1=start((s,pets)=>{
    const f=s.cb.foes.find(x=>x.id==='wild-kind1');
    assert.ok(catchOne(s,pets,f));
    const r=s.world.state.crew.roster.at(-1);
    assert.equal(r.duty,'rest');assert.ok(r.traits.length>=1 && r.traits.length<=3);assert.deepEqual(r.traits,rollTraits(spec.pets,'wild-kind1',0));
    assert.ok(pets.choice().options.some(o=>o.name==='换它随身'));pets.cancel();
    return saved(s);
  },meta('kind2'));
  // The same day again: it is caught, no second one stands there.
  start(s=>assert.ok(!s.cb.foes.some(f=>f.pet&&f.type==='kind1'&&!f.gone)),day1);
  const day2=start(s=>campMorning(saved(s),spec,{}),day1);
  start((s,pets)=>{
    const f=s.cb.foes.find(x=>x.pet&&x.type==='kind1'&&!x.gone);
    assert.equal(f.id,'wild-kind1-'+s.level.today);
    for(const t of ['a','b','c','d'])s.world.state.crew.roster.push({id:t,type:'kind1',traits:[],duty:'rest',learned:[],xp:0,training:0});
    assert.match(pets.full(),/住满/);assert.equal(catchOne(s,pets,f),false);
  },day2);
});

test('同种合并升星，学到对方的好词条；放归要点两次',()=>start((s,pets)=>{
  const R0=s.world.state.crew.roster;R0[0].traits=['timid'];R0[1].traits=['fierce'];
  const before=pets.actor('p0').hpMax;
  assert.ok(pets.merge('p0'));run(s,.1);
  assert.deepEqual(R0.map(r=>r.id),['p0','p2']);assert.equal(R0[0].star,1);assert.deepEqual(R0[0].traits,['timid','fierce']);
  assert.ok(pets.actor('p0').hpMax>before);assert.equal(pets.actor('p1'),null);
  assert.equal(pets.merge('p0'),false,'没有同种了');
  pets.useGallery(true);pets.open();pets.browse(1);
  const press=()=>pets.choose(pets.choice().options.findIndex(o=>/放归/.test(o.name)));
  press();assert.equal(R0.length,2);press();run(s,.1);assert.equal(R0.length,1);
  assert.ok(pets.choice());
},meta('kind1','kind1','kind2')));

test('词条按编号定下来，读档重来也不变；有的只在夜里或巡逻时算数',()=>{
  const cfg=spec.pets, kind=cfg.kinds.kind1;
  const rolls=Array.from({length:300},(_,i)=>rollTraits(cfg,'w'+i,2));
  assert.deepEqual(rolls,Array.from({length:300},(_,i)=>rollTraits(cfg,'w'+i,2)));
  assert.equal(new Set(rolls.flat()).size,Object.keys(cfg.traits).length,'每一种都出得来');
  assert.ok(rolls.some(t=>t.length===3) && rolls.some(t=>t.length===1));
  const dmg=(traits,now)=>petStats(kind,{xp:0,training:0,traits},cfg,now).dmg;
  assert.equal(dmg(['owl'],{night:true,duty:'rest'}),dmg([],{})*1.3);
  assert.ok(dmg(['warden'],{night:false,duty:'patrol'})>dmg(['warden'],{night:false,duty:'carry'}));
  const r=cleanCrew({roster:[{id:'a',type:'kind1',duty:'king',traits:['owl','owl','__proto__'],star:9}]},cfg.kinds).roster[0];
  assert.deepEqual([r.duty,r.traits,r.star],[undefined,['owl'],3]);
});

test('巡逻满了能换下最弱的，自动安排按属性分活、把最能打的派去巡逻，驻守和随身的不动',()=>start((s,pets)=>{
  pets.open();pets.useGallery(true);
  const pick=id=>pets.browse(pets.choice().collection.entries.findIndex(e=>e.id===id));
  const press=re=>{const c=pets.choice(),i=c.options.findIndex(o=>re.test(o.name));assert.ok(i>=0,String(re));const o=c.options[i];pets.choose(i);return o;};
  pets.assign('p1','patrol');pets.assign('p2','patrol');
  pick('p3');const o=press(/^去巡逻/);
  assert.match(o.text,/^换下/);
  const on=Object.entries(duties(s)).filter(([,d])=>d==='patrol').map(([id])=>id);
  assert.equal(on.length,2);assert.ok(on.includes('p3'));
  // Everything asleep, one press puts the camp to work.
  for(const id of on)pets.assign(id,'rest');
  s.world.state.crew.roster.find(r=>r.id==='p3').training=6;
  pick('p1');press(/^自动安排/);
  assert.equal(duties(s).p0,'carry');assert.equal(duties(s).p3,'patrol');
  assert.equal(Object.values(duties(s)).filter(d=>d==='patrol').length,2);
  assert.match(pets.choice().collection.feedback.message,/安排好了/);
  press(/^自动安排/);assert.match(pets.choice().collection.feedback.message,/最合适/);
},meta('kind1','kind2','kind3','kind4','kind1')));
