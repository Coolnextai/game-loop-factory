// What comes first (jobs.js): a wave by its plan, a companion by the order it was told, a neighbour by its chores. And
// how far a companion can grow (crew.js petLevel).
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {workshop} from '../scripts/daybreak.mjs';
import {twilight} from '../scripts/twilight.mjs';
import {makeScene,run} from '../src/act/sim.js';
import {startMeta} from '../src/act/world.js';
import {cleanMeta} from '../src/act/save.js';
import {createSiege} from '../src/act/siege.js';
import {petLevel,petStats,cleanCrew} from '../src/act/crew.js';
import {TASKS,firstOf,orderOf,toFront,planOf,aimsOf,rankIn,checkPlans} from '../src/act/jobs.js';

await R.init();
const spec=twilight(workshop()),plans=spec.line.squad.plans;
const start=(m,fn)=>{const s=makeScene(R,spec,{combat:true,meta:m});try{run(s,.1);return fn(s,Object.fromEntries(s.mods.map(x=>[x.id,x])));}finally{s.cb.nav.dispose();s.phys.world.free();}};
const crew=(...roster)=>{const m=startMeta(spec);m.wallet.gold=900;m.crew={seen:[],roster};return m;};

test('清单从上往下找第一件能做的；坏的清单补全，点一下提到最前',()=>{
  assert.equal(firstOf(['a','b','c'],x=>x!=='a'),'b');assert.equal(firstOf(['a'],()=>false),null);
  assert.deepEqual(orderOf(['mend','nope','mend'],TASKS),['mend','fight','heal','haul']);
  assert.deepEqual(toFront(['fight','heal','mend'],'mend'),['mend','fight','heal']);
  assert.deepEqual(checkPlans(plans),[]);
  assert.ok(checkPlans([{id:'x',name:'x',first:['guns','guns']}]).length && checkPlans([]).length);
});

test('相邻两波打法不同，三种轮着来；先拆工事的先看箭塔，先杀守军的先看人',()=>{
  for(let c=0;c<4;c++)for(let n=0;n<4;n++)assert.notEqual(planOf(plans,c,n),planOf(plans,c,n+1));
  assert.equal(new Set([0,1,2].map(n=>planOf(plans,3,n).id)).size,3);assert.equal(planOf(null),null);
  const fire={at:[0,0,0]},gun={def:{shoots:{}}},wall={def:{edge:true}},man={ch:{}};
  const order=(id,role)=>{const a=aimsOf(plans.find(p=>p.id===id),role);return [fire,gun,wall,man].sort((x,y)=>rankIn(a,x,fire)-rankIn(a,y,fire))[0];};
  assert.equal(order('snuff','mortar'),fire);assert.equal(order('raze','mortar'),gun);assert.equal(order('hunt','mortar'),man);
  assert.equal(order('raze','breach'),wall);
});

test('投石机按这一波的打法挑目标：拆工事的砸箭塔，扑营火的砸火',()=>{
  const target=n=>{
    const walkers=['guard','lob'].map((id,i)=>({id,lane:{path:[]},hp:20,def:{speed:3,rank:i?'mortar':'shield',reach:1},lane:{path:[[0,-30],[0,0]]},li:1,rand:()=>0,ch:{feet:[0,0,-22],vel:[0,0,0],T:{height:2,radius:.8}}}));
    const level={cycle:0,groundAt:()=>0,foes:walkers.flatMap(f=>[{id:f.id,lane:'path',wave:n,from:'hill',role:f.squadRole}])};
    for(let k=0;k<n;k++)level.foes.push({id:'x'+k,lane:'path',wave:k,from:'hill'}); // the waves before it
    const guard={at:[0,0,0],hp:30,hpMax:30},tower={id:'turret',hp:20,hpMax:20,collider:{},at:[6,0,-4],def:{shoots:{},foot:.6,solid:1.5}};
    const hits=[],hero={hp:10,ch:{feet:[30,0,30],vel:[0,0,0]}};
    const combat={hero,allies:[],foes:walkers,time:1,lob:o=>hits.push(o.at)};
    const siege=createSiege({cfg:{...spec.line.squad,columns:undefined},walkers,level,combat,guard,put:()=>[tower],events:[],hurt(){}});
    for(let i=0;i<60*14 && !hits.length;i++){combat.time+=1/60;siege.act(walkers[1],1/60,v=>({move:v}),22,22);siege.step(1/60);}
    assert.ok(hits.length,'要投出来');
    const [x,,z]=hits[0];return Math.hypot(x-6,z+4)<Math.hypot(x,z)?'tower':'fire';
  };
  assert.equal(planOf(plans,0,0).id,'snuff');assert.equal(target(0),'fire');
  assert.equal(planOf(plans,0,1).id,'raze');assert.equal(target(1),'tower');
});

test('打法写在下一波的提示里',()=>start(startMeta(spec),(s,{waves})=>{
  assert.equal(waves.planName(0),'直扑营火');assert.equal(waves.planName(1),'先拆工事');assert.equal(waves.planName(2),'先杀守军');
}));

test('巡逻的伙伴照自己的清单来：先修工事的，敌人来了也先修；顺序跟着存档走',()=>{
  const go=tasks=>start(crew({id:'p0',type:'kind1',duty:'patrol',...(tasks?{tasks}:{})}),(s,{line,pets,waves})=>{
    s.ch.teleport([2,s.level.groundAt(2,-9)+.05,-9]);
    assert.ok(line.buildAt([4.5,s.level.groundAt(4.5,7.5),7.5],'turret'));
    waves.step(480);run(s,1);
    const t=line.standing().find(x=>x.def),a=pets.actor('p0');t.hp=t.hpMax*.3;
    a.ch.teleport([5,s.level.groundAt(5,5)+.05,5]);
    const foe=s.cb.foes.find(f=>f.wave&&!f.dormant&&!f.gone);foe.hp=foe.hpMax=400;
    let most=0,went=false;const hp=t.hp;
    for(let i=0;i<10;i++){foe.ch.teleport([9,s.level.groundAt(9,1)+.1,1]);foe.dazed=1;run(s,.3);most=Math.max(most,t.hp);went ||= !!pets.readout().roster[0].target;}
    return {fixed:most>hp+.2,went,meta:cleanMeta(JSON.parse(JSON.stringify(s.world.meta())),{items:s.world.items}).meta};
  });
  const plain=go(null);assert.ok(plain.went && !plain.fixed,'默认先迎敌');
  const told=go(['mend','fight','heal','haul']);assert.ok(told.fixed && !told.went,'先修工事，够得着的顺手打，不追出去');
  assert.deepEqual(told.meta.crew.roster[0].tasks,['mend','fight','heal','haul']);
});

test('面板上点一下，那件事提到最前',()=>start(crew({id:'p0',type:'kind1',duty:'patrol'}),(s,{pets})=>{
  pets.open();pets.useGallery(true);pets.browse(0);
  const names=()=>pets.choice().options.filter(o=>o.role==='first').map(o=>o.name);
  assert.deepEqual(names(),['迎敌','养伤','捡战利品','修工事']);
  pets.choose(pets.choice().options.findIndex(o=>o.name==='修工事'));
  assert.deepEqual(names(),['修工事','迎敌','养伤','捡战利品']);
}));

test('铁匠白天自己去修坏了的工事，修好回来；主角去铺子随时能打铁',()=>{
  const m=startMeta(spec);m.wallet.gold=900;m.bag.push({item:'amber',n:30});
  start(m,(s,{homes,line})=>{
    for(const p of spec.homes.plots)assert.ok(homes.mend(p.id),'三间都能修');
    run(s,18);s.ch.teleport([2,s.level.groundAt(2,-9)+.05,-9]);
    line.buildAt([4.5,s.level.groundAt(4.5,7.5),7.5],'turret');
    const t=line.standing().find(x=>x.def);t.hp=t.hpMax*.6;run(s,8);
    assert.equal(homes.readout().people[0].doing,'mend');
    s.ch.teleport([-15.4,s.level.groundAt(-15.4,0)+.05,0]);run(s,.1);assert.equal(homes.act(),'打铁');
    run(s,22);assert.equal(t.hp,t.hpMax);run(s,20);
    const [p]=homes.readout().people;assert.ok(Math.hypot(p.at[0]+15.45,p.at[2]+1.05)<.5,'回到铺子 '+p.at);
  });
});

test('伙伴越升越慢，上限跟着守住的夜数走；满级满星也压不过一座营地；老存档按新表换算',()=>{
  const c=spec.pets,lv=(xp,n,training=0)=>petLevel({xp,training},c,n);
  assert.deepEqual([lv(0,0).lv,lv(3,0).lv,lv(4,0).lv,lv(10,0).lv,lv(11,0).lv],[1,1,2,2,3]);
  assert.equal(lv(999,0).lv,5);assert.equal(lv(999,3).lv,8);assert.equal(lv(9999,50).lv,15);assert.ok(lv(999,0).full);
  assert.ok(lv(38,3).lv<=5,'原来的二十级');
  const old={xp:38,training:0,learned:[],skill:'move2',star:0,fang:0,vigor:0};
  for(const d of Object.values(c.kinds))for(const k of d.skills){
    const top=petStats(d,{...old,xp:9999,star:3,fang:99,vigor:99,skill:k.id},c,{nights:50}),first=petStats(d,{...old,xp:0,skill:k.id},c);
    assert.ok(top.every>=.65,'出手不快过 0.65 秒');assert.ok(top.dmg/first.dmg<3,'一头到顶不到三倍');assert.ok(top.dmg/top.every<11,d.name+k.name+' '+top.dmg/top.every);
    assert.ok(petStats(d,{...old,skill:k.id},c,{nights:3}).dmg<first.dmg*1.3);
  }
  // Every other game keeps the plain rule.
  assert.equal(petLevel({xp:38,training:2},{xpStep:2}).lv,22);
});

test('到头了就不收钱，说清再守一夜能到几级；喂也有次数',()=>start(crew({id:'p0',type:'kind1',xp:999}),(s,{pets})=>{
  const gold=s.world.state.wallet.gold;
  assert.equal(pets.train?.('p0') ?? false,false);assert.equal(s.world.state.wallet.gold,gold);
  pets.open();pets.useGallery(true);pets.browse(0);
  const o=pets.choice().options.find(x=>x.role==='train');assert.match(o.name+o.text,/到头/);assert.match(o.text,/再守住一夜能到 6 级/);
}));
