// The day's places: what is there, what is beaten stays beaten, and what that does to the night.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {workshop} from '../scripts/daybreak.mjs';
import {twilight,watchWithTown} from '../scripts/twilight.mjs';
import {makeScene,run} from '../src/act/sim.js';
import {startMeta,campMorning} from '../src/act/world.js';
import {cleanMeta} from '../src/act/save.js';
import {buildLevel} from '../src/act/level.js';
import {battleSpec} from '../src/act/battle.js';
import {checkWilds,vanguard} from '../src/act/wilds.js';
import {MOVE} from '../src/act/controller.js';

await R.init();
const spec=twilight(workshop());
const on=(day)=>{const m=startMeta(spec);m.stats.cycle=m.stats.calendar=day;return m;};
const level=(day)=>buildLevel(spec,{meta:on(day)});
function start(fn,meta=on(0),game=spec){
  const s=makeScene(R,game,{combat:true,meta});
  try{
    run(s,.1);
    return fn(s,Object.fromEntries(s.mods.map(m=>[m.id,m])));
  }finally{s.cb.nav.dispose();s.phys.world.free();}
}
const saved=s=>cleanMeta(JSON.parse(JSON.stringify(s.world.meta())),{items:s.world.items}).meta;
const foe=(s,id)=>s.cb.foes.find(f=>f.id===id);
const stand=(s,x,z)=>s.ch.teleport([x,s.level.groundAt(x,z)+.05,z]);
const fell=(s,site)=>{for(const f of s.level.foes)if(f.site===site)Object.assign(foe(s,f.id),{hp:0,act:{kind:'down',t:0}});run(s,.1);};
const tonight=s=>s.cb.foes.filter(f=>f.wave).map(f=>f.id);

test('到后面几天，白天的敌营也离营地五十五米开外，站在营地里基本望不见',()=>{
  // From an eye at the fire and round the camp, over the ground between, to the head of whoever stands there.
  const eyes=[[0,0]];for(const r of [8,14,20])for(let i=0;i<16;i++)eyes.push([Math.sin(i/16*Math.PI*2)*r,Math.cos(i/16*Math.PI*2)*r]);
  for(const day of [2,4,6]){
    const l=level(day),g=(x,z)=>l.groundAt(x,z)??-9;
    const seen=([x,,z])=>eyes.filter(([a,b])=>{
      const from=g(a,b)+2.6,to=g(x,z)+1.9,d=Math.hypot(x-a,z-b);
      for(let t=2;t<d-1;t++)if(g(a+(x-a)*t/d,b+(z-b)*t/d)>from+(to-from)*t/d)return false;
      return true;
    }).length/eyes.length;
    const fronts=l.wilds.sites.filter(s=>s.front);assert.ok(fronts.length);
    for(const s of fronts){
      assert.ok(Math.hypot(...s.at)>=55,'第 '+(day+1)+' 天 '+s.name+' '+Math.hypot(...s.at));
      const pack=l.foes.filter(f=>!f.wave&&f.site===s.id);
      assert.ok(pack.reduce((n,f)=>n+seen(f.at),0)/pack.length<.2,s.name+' 望得见');
    }
  }
});

test('白天有八类去处，挣钱的都在跑十秒以内；悬赏每天换地方',()=>{
  const seen=new Set();
  for(const day of [0,1,2]){
    const l=level(day), roads=new Set(l.foes.filter(f=>f.wave).map(f=>f.lane));
    const packs=l.foes.filter(f=>!f.wake&&!f.pet);
    assert.ok(packs.length>=25,'白天的怪 '+packs.length);
    for(const s of l.wilds.sites){
      assert.ok(Math.hypot(...s.at)<66,s.name+' 离营火 '+Math.hypot(...s.at));
      assert.ok(packs.some(f=>f.site===s.id)||l.spots.some(p=>p.site===s.id),s.name+' 是空的');
    }
    const bounty=l.wilds.sites.filter(s=>s.kind==='bounty');
    assert.equal(bounty.length,1);seen.add(bounty[0].id);
    // Red lights stand on the roads marched on tonight and on no other.
    assert.deepEqual(new Set(l.wilds.sites.filter(s=>s.front).map(s=>s.lane)),roads);
  }
  assert.equal(seen.size,3);
});

test('每个去处、每只怪、每处资源都能从营火走到，不用绕远',()=>{
  for(const day of [0,1,2])start(s=>{
    const nav=s.cb.nav.for(MOVE), from=[0,s.level.groundAt(0,3),3];
    const all=[...s.level.wilds.sites.map(p=>[p.id,p.at[0],p.at[1]]),
      ...s.level.foes.filter(f=>!f.wake).map(f=>[f.id,f.at[0],f.at[2]]),
      ...s.level.spots.filter(p=>p.kind==='pickup').map(p=>[p.id,p.at[0],p.at[2]])];
    for(const [id,x,z] of all){
      const way=nav.path(from,[x,s.level.groundAt(x,z),z]);
      const end=way?.points.at(-1);
      assert.ok(end && Math.hypot(end[0]-x,end[2]-z)<1.8,id+' 走不到');
      const long=way.points.reduce((n,p,i)=>i?n+Math.hypot(p[0]-way.points[i-1][0],p[2]-way.points[i-1][2]):0,0);
      assert.ok(long<Math.hypot(x,z)+14,id+' 要绕 '+long.toFixed(0)+' 米');
    }
    // One wedged in a rock never comes to rest, and costs more than all the others.
    run(s,1);
    for(const f of s.cb.foes)if(f.site&&!f.gone)assert.ok(f.ch.grounded,f.id+' 卡在东西里');
  },on(day));
});

test('白天打掉敌营，今晚那几个就不来；钱只给一次，读档不复生，没打掉的照来',()=>{
  const usual=start(s=>tonight(s).length);
  const after=start((s,{wilds,waves})=>{
    const gold=s.world.state.wallet.gold, camp=wilds.sites().find(x=>x.kind==='camp'&&x.id==='front-road1');
    const gone=s.level.foes.filter(f=>f.site===camp.id);
    assert.ok(gone.length>=2);
    fell(s,camp.id);
    const worth=gone.reduce((n,f)=>n+foe(s,f.id).def.worth,0);
    assert.equal(s.world.state.wallet.gold,gold+worth+s.level.wilds.front.purse);
    run(s,.2);assert.equal(s.world.state.wallet.gold,gold+worth+s.level.wilds.front.purse);
    assert.deepEqual([...wilds.cut].sort(),gone.map(f=>f.stands).sort());
    assert.ok(waves);
    return saved(s);
  });
  start((s,{wilds,waves})=>{
    const gold=s.world.state.wallet.gold;
    for(const f of s.level.foes)if(f.site==='front-road1')assert.ok(foe(s,f.id).gone,f.id+' 又活了');
    assert.ok(wilds.sites().find(x=>x.id==='front-road1').done);
    run(s,.2);assert.equal(s.world.state.wallet.gold,gold);
    waves.step(480);run(s,.1);
    assert.equal(waves.hour,'night');
    // Everyone out in the field has gone to ground.
    assert.ok(s.level.foes.filter(f=>f.site).every(f=>foe(s,f.id).gone));
    const met=new Set();
    for(let k=0;k<6;k++){
      for(const f of s.cb.foes)if(f.wave&&!f.dormant&&f.hp>0){met.add(f.id);f.hp=0;f.gone=true;}
      waves.step(waves.clock.every/2+.1);run(s,.1);
    }
    assert.equal(met.size,usual-wilds.cut.size);
    for(const id of wilds.cut)assert.ok(!met.has(id),id+' 晚上还是来了');
  },after);
  const next=start(s=>campMorning(saved(s),spec,{}),after);
  start((s,{wilds})=>{
    assert.equal(wilds.cut.size,0);
    assert.ok(s.level.foes.filter(f=>f.site).every(f=>!foe(s,f.id).gone),'第二天要重新有怪');
  },next);
});

test('先遣兵不抽首领，每条路每一波至少留一个',()=>{
  const lanes=[{id:'a',name:'甲',path:[[0,40],[0,0]]}];
  const pool=[1,1,1,2,2,3].map((wave,i)=>({id:'f'+i,type:i===2?'bow':'axe',lane:'a',wave,...(i===5?{boss:true}:{})}));
  const v=vanguard({share:.5,most:4,purse:8,behind:['bow'],at:{a:[0,30]}},pool,lanes);
  const sent=v.pieces.map(p=>p.stands);
  assert.ok(sent.length>=2 && !sent.includes('f5') && !sent.includes('f2'));
  for(const w of [1,2])assert.ok(pool.some(f=>f.wave===w&&!sent.includes(f.id)));
  assert.equal(vanguard({share:.5,most:4,at:{}},pool,lanes).pieces.length,0);
  assert.ok(checkWilds({sites:[{id:'x',name:'甲',kind:'shop',at:[0,0]}]}).length);
  assert.ok(checkWilds({sites:[]},[{kind:'foe',id:'q',site:'nowhere'}]).length);
});

test('金脉一下一下敲出金币，按键和挥武器都行；敲一半读档还是一半，敲空了第二天才有',()=>{
  const half=start((s,{things})=>{
    const p=s.level.spots.find(p=>p.id==='lode-1'), gold=()=>s.world.state.wallet.gold, had=gold();
    stand(s,p.at[0]+1,p.at[2]);run(s,.1);
    assert.equal(things.act(),'凿金');
    run(s,.1,t=>({talk:t<.02}));assert.equal(gold(),had+p.gold);
    s.cb.strikables().find(q=>q.id===p.id).hit({heavy:false});
    assert.equal(gold(),had+2*p.gold);
    return saved(s);
  });
  const empty=start((s,{things})=>{
    const p=s.level.spots.find(p=>p.id==='lode-1'), had=s.world.state.wallet.gold;
    for(let i=0;i<6;i++)s.cb.strikables().find(q=>q.id===p.id)?.hit({heavy:false});
    assert.equal(s.world.state.wallet.gold,had+(p.hits-2)*p.gold+p.last);
    assert.ok(things.spent(p.id));
    stand(s,p.at[0]+1,p.at[2]);run(s,.1);assert.notEqual(things.act(),'凿金');
    return campMorning(saved(s),spec,{});
  },half);
  start((s,{things})=>assert.ok(!things.spent('lode-1')),empty);
});

test('目标指向最近还能挣钱的去处，清掉就换下一处，黄昏在外面时指回营火',()=>start((s,{wilds,waves})=>{
  stand(s,0,-24);run(s,.1);
  assert.match(wilds.guide().text,/金矿坑/);
  for(const p of s.level.spots)if(p.site==='lode')for(let i=0;i<9;i++)s.cb.strikables().find(q=>q.id===p.id)?.hit({heavy:false});
  run(s,.1);
  assert.ok(wilds.sites().find(x=>x.id==='lode').done);
  assert.doesNotMatch(wilds.guide().text,/金矿坑/);
  assert.ok(wilds.shapes().every(x=>x.id!=='lode'));
  waves.step(425);stand(s,0,-39);run(s,.1);
  assert.equal(waves.hour,'dusk');assert.equal(wilds.guide().why,'home');
  stand(s,2,3);run(s,.1);assert.equal(wilds.guide(),null);
}));

test('选关演练和带小镇的旧作品没有野外去处',()=>{
  const drill=battleSpec(spec);
  assert.ok(!drill.wilds && drill.pieces.every(p=>p.site==null));
  assert.equal(watchWithTown(workshop()).wilds,undefined);
});

const gapTo=(a,b)=>Math.hypot(a.ch.feet[0]-b.ch.feet[0],a.ch.feet[2]-b.ch.feet[2]);
/** Only this site's foes are left standing: what one pack does is not another's doing. */
const alone=(s,...ids)=>{for(const f of s.cb.foes)if((f.site||f.pet)&&!ids.includes(f.id)){f.hp=0;f.gone=true;f.ch.collider.setEnabled(false);}};
const shootAt=(s,f)=>s.cb.launch({from:s.cb.hero,origin:[f.ch.feet[0]+1,f.ch.feet[1]+.5,f.ch.feet[2]],target:f,spec:{dmg:1,knock:0,poise:0,speed:40,grav:0,bolt:true}});

test('远处放箭会招来那一只和近旁的同伴；追太远就回家，回到家养好伤',()=>start(s=>{
  const f=foe(s,'orchard-kind5-0'), mate=foe(s,'orchard-kind5-4'), H=s.cb.hero;H.hp=H.hpMax=999;
  alone(s,f.id,mate.id,'orchard-kind5-2');
  // Twenty metres back along the road from the fire.
  const road=s.cb.nav.for(MOVE).path(f.ch.feet,[0,s.level.groundAt(0,3),3]).points.find(p=>Math.hypot(p[0]-f.ch.feet[0],p[2]-f.ch.feet[2])>20);
  s.ch.teleport([road[0],road[1]+.1,road[2]]);run(s,.2);
  const from=gapTo(f,H);assert.ok(from>19 && !f.aware,'离它 '+from);
  shootAt(s,f);run(s,.4);
  assert.ok(f.aware && f.hp<f.hpMax,'挨了箭要有反应');
  run(s,1);assert.ok(mate.aware,'近旁的同伴一起上');
  assert.ok(!foe(s,'orchard-kind5-2').aware,'隔着十几米的不跟着来');
  let near=99;for(let i=0;i<40;i++){run(s,.25);near=Math.min(near,gapTo(f,H));}
  assert.ok(near<3,'追到跟前 '+near);assert.ok(H.hp<999,'还要咬得到人');
  stand(s,30,0);run(s,1);assert.ok(!f.aware,'跑出它的地界');
  run(s,14);assert.ok(Math.hypot(f.ch.feet[0]-f.home[0],f.ch.feet[2]-f.home[2])<8);
  assert.equal(f.hp,f.hpMax);
}));

test('伙伴打它，它就回头咬伙伴；主角再动手又转回来',()=>{
  const m=on(0);m.crew={seen:['kind3'],roster:[{id:'mine',type:'kind3'}]};
  start((s,{pets})=>{
    const f=foe(s,'scree-kind5-0'), pal=pets.actor('mine');alone(s,f.id);
    stand(s,f.ch.feet[0]-2,f.ch.feet[2]+6);run(s,.1);
    pal.hp=pal.hpMax=500;pal.ch.teleport([f.ch.feet[0]+1.5,f.ch.feet[1]+.1,f.ch.feet[2]]);
    s.cb.strike(f.id,{dmg:1,poise:0},pal.ch.feet,pal.id);
    assert.ok(f.prey===pal,'要记住是谁打的');
    const life=pal.hp;
    s.cb.order([pal.id],pal.ch.feet);f.hp=f.hpMax=99;
    run(s,6);assert.ok(pal.hp<life,'要咬到伙伴');
    s.cb.strike(f.id,{dmg:1,poise:0},s.ch.feet,'hero');assert.ok(!f.prey);
  },m);
});

test('从背后蹲着摸过去：小怪一刀倒，老兽掉一大截但不倒；头顶先给提示',()=>{
  for(const [id,left] of [['orchard-kind5-0',0],['lode-shell-1',0],['elder-0',44]])start(s=>{
    const f=foe(s,id);alone(s,id);f.grazeT=9;
    const y=f.ch.yaw, back=d=>[f.ch.feet[0]-Math.sin(y)*d,f.ch.feet[2]-Math.cos(y)*d];
    stand(s,...back(4));run(s,.1);
    let marked=false,cut=false;
    for(let t=0;t<6&&!cut;t+=1/60){
      const open=s.cb.minds().find(m=>m.id===id)?.open;marked||=open;
      const [dx,dz]=[f.ch.feet[0]-s.ch.feet[0],f.ch.feet[2]-s.ch.feet[2]],l=Math.hypot(dx,dz);
      cut=run(s,1/60,()=>({move:[dx/l,dz/l],crouch:true,attack:!!open})).some(r=>r.events.some(e=>e.type==='takedown'&&e.to===id));
    }
    assert.ok(marked && cut,id+' 没背刺成');assert.equal(Math.max(0,f.hp),left);
    if(left)assert.ok(f.aware,'没倒的要翻脸');
  });
});

test('跑过去会被听见，蹲着走不会',()=>{
  const heard=crouch=>start(s=>{
    const f=foe(s,'orchard-kind5-0');alone(s,f.id);f.grazeT=9;
    const y=f.ch.yaw;stand(s,f.ch.feet[0]-Math.sin(y)*8,f.ch.feet[2]-Math.cos(y)*8);run(s,.1);
    run(s,crouch?2:1,()=>({move:[Math.sin(y),Math.cos(y)],crouch}));
    return f.sus>0 || f.aware;
  });
  assert.equal(heard(false),true);assert.equal(heard(true),false);
});
