// A night held: the morning comes where one stands (dawn.js). Nobody is moved, the smith answers, what lay about lies
// about still, and the last of the raid goes back the way it came.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import {workshop} from '../scripts/daybreak.mjs';
import {twilight} from '../scripts/twilight.mjs';
import {makeScene,run} from '../src/act/sim.js';
import {startMeta,campMorning} from '../src/act/world.js';
import {cleanMeta} from '../src/act/save.js';
import {carryOver,settled,DAWN} from '../src/act/dawn.js';
import {heavens} from '../src/act/heavens.js';

await R.init();
const spec=twilight(workshop());
const scene=meta=>{const s=makeScene(R,spec,{combat:true,meta});run(s,.1);s.by=Object.fromEntries(s.mods.map(x=>[x.id,x]));return s;};
const end=s=>{s.cb.nav.dispose();s.phys.world.free();};
const saved=s=>cleanMeta(JSON.parse(JSON.stringify(s.world.meta())),{items:s.world.items}).meta;

test('守住一夜，主角、随身伙伴和铁匠都在原地，血和体力照旧；铁匠在新的一天里照样应声',()=>{
  const m=startMeta(spec);m.wallet.gold=900;m.bag.push({item:'amber',n:30});m.crew={seen:[],roster:[{id:'p0',type:'kind1'}]};
  const a=scene(m);a.by.homes.mend('homestead-0');run(a,18);
  a.ch.teleport([-6.5,a.level.groundAt(-6.5,5)+.05,5],2.4);run(a,.5);
  a.cb.hero.hp=a.cb.hero.hpMax-3;a.cb.hero.stamina=20;
  const pet=a.cb.allies.find(f=>f.id==='ally:p0'),was={hero:[...a.ch.feet],yaw:a.ch.yaw,pet:[...pet.ch.feet],smith:[...a.by.homes.folk[0].at]};
  const b=scene(campMorning(saved(a),spec,{lost:false,forts:a.by.line.fortRows(),garrison:a.by.line.garrison()}));
  assert.equal(carryOver(a,b),true);
  const same=(p,q)=>assert.ok(Math.hypot(p[0]-q[0],p[2]-q[2])<.01,p+' '+q);
  same(b.ch.feet,was.hero);assert.ok(Math.abs(b.ch.yaw-was.yaw)<1e-6);
  same(b.cb.allies.find(f=>f.id==='ally:p0').ch.feet,was.pet);same(b.by.homes.folk[0].at,was.smith);
  assert.equal(b.cb.hero.hp,b.cb.hero.hpMax-3);assert.equal(b.cb.hero.stamina,20);
  assert.equal(b.level.cycle,1);
  b.ch.teleport([-15.4,b.level.groundAt(-15.4,0)+.05,0]);run(b,.1);
  b.by.homes.step(.02,{talkPressed:true});assert.equal(b.by.homes.visit(),'forge');
  assert.ok(b.by.homes.forge && b.by.homes.forge!==a.by.homes.forge);
  end(a);end(b);
});

test('主程序换日时重新取住家和铁匠铺，不抓着前一天的不放',()=>{
  const src=readFileSync(new URL('../src/act/main.js',import.meta.url),'utf8');
  assert.match(src,/let homes\s*=/);
  assert.match(src.slice(src.indexOf('function bindWatch')),/homes=mod\('homes'\);smithed=homes\?\.forge/);
  assert.match(src,/forgePage\(\{current:\(\)=>homes/);
});

test('正在出招、跳着，或眼前还有敌人时先不换；最多等八秒',()=>{
  const ch={mode:'ground',grounded:true,feet:[0,0,0]},cb={hero:{hp:9,act:null}},line={threats:[]};
  assert.ok(settled({ch,cb,line}));
  assert.ok(!settled({ch,cb:{hero:{hp:9,act:{}}},line}));
  assert.ok(!settled({ch:{...ch,grounded:false},cb,line}));
  const near={threats:[{ch:{feet:[DAWN.sight-1,0,0]}}]};
  assert.ok(!settled({ch,cb,line:near},DAWN.patient-.1));assert.ok(settled({ch,cb,line:near},DAWN.patient+.1));
  assert.ok(settled({ch,cb,line:{threats:[{ch:{feet:[DAWN.sight+1,0,0]}}]}}));
});

test('天亮了，剩下的敌人往来路退，不再打',()=>{
  const s=scene(startMeta(spec)),{line,waves}=s.by;
  waves.step(480);run(s,14);
  const left=line.threats;assert.ok(left.length);
  const far=f=>Math.hypot(f.ch.feet[0],f.ch.feet[2]),before=left.map(far),fire=line.standing()[0].hp;
  line.withdraw();assert.equal(line.events.at(-1).type,'rout');run(s,5);
  const gone=left.filter((f,i)=>f.hp<=0 || f.gone || far(f)>before[i]+3);
  assert.ok(gone.length>=left.length*.8,gone.length+'/'+left.length);assert.equal(line.standing()[0].hp,fire);
  end(s);
});

test('夜的最后一段到清晨是连着亮起来的：太阳不跳，暗度只减不增',()=>{
  const skies=[{day:'clear',night:'aurora'}],list=[];
  for(let u=.8;u<1;u+=.005)list.push(heavens({day:false,u},1,skies));
  for(let u=0;u<.12;u+=.002)list.push(heavens({day:true,u},2,skies));
  for(const [i,s] of list.entries())s.dark ??= i<40?2:0; // out of the change the hour alone says
  for(let i=1;i<list.length;i++){
    assert.ok(list[i].dark<=list[i-1].dark+1e-6,'暗度 '+i);assert.ok(list[i-1].dark-list[i].dark<.12,'一下亮太多 '+i);
    // Below the ridge it may go round to the other side unseen.
    if(list[i-1].sun[1]>-.04)assert.ok(Math.hypot(...list[i].sun.map((v,k)=>v-list[i-1].sun[k]))<.09,'太阳跳了 '+i);
  }
  assert.equal(list[0].dark,2);assert.equal(list.at(-1).dark,0);
});
