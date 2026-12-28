import {test} from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {createDynamics,planeLevels} from '../src/act/dynamics.js';
import {mapPointer,planeSave} from '../src/act/physics-view.js';
import {makeScene,run} from '../src/act/sim.js';
import {assemble} from '../src/act/creation.js';
import {apply,checkDraft,remake} from '../src/act/remake.js';
import {workFile,parseWork} from '../platform/src/works.js';
import {capabilityBook,findPages} from '../src/act/capabilities.js';
await R.init();

const arena={
  size:[10,10],walls:.86,vars:{hits:0},hud:{hits:'命中'},
  bodies:[{id:'ball',type:'dynamic',r:.3,at:[5,5],mass:2,damping:.55},
    {id:'gate',type:'sensor',r:.5,at:[6.5,5]}],
  rules:[{on:'tap',do:[{pulse:'ball',from:'point',radius:5,strength:10,speed:5}]},
    {on:'enter',a:'gate',b:'ball',do:[{mark:'self'},{add:['hits',1]}]},
    {on:'idle',when:{marked:'gate'},do:[{result:'won'}]}]
};
const draft=(physics=arena)=>assemble({camp:{pieces:[],physics},how:'点击场内，击球穿过感应区。'},{title:'试验场'});
const near=(x,y,e=.01)=>assert.ok(Math.abs(x-y)<e,x+' ≠ '+y);
function scene(t,config=arena,stage=0){
  const s=createDynamics(R,config,stage);
  t.after(()=>s.dispose());
  return s;
}
test('任意落点在传播到达后只推一次，感应区穿过，墙面反弹，阻尼停稳才结算',t=>{
  const s=scene(t),b=s.byId.get('ball');
  s.input({on:'tap',point:[3,5]});
  s.advance(.2);assert.deepEqual(b.at,[5,5]);assert.equal(s.quiet,false);
  const ev=s.advance(.2);
  assert.equal(ev.filter(x=>x.type==='impulse').length,1);
  assert.ok(b.velocity[0]>4.7&&b.velocity[0]<5);
  const events=s.advance(1.8);
  assert.ok(events.some(x=>x.type==='exit'&&[x.a,x.b].includes('gate')));
  assert.ok(b.velocity[0]<0);near(b.at[1],5);
  assert.equal(s.vars.hits,1);assert.equal(s.outcome,null);
  assert.ok(!events.some(x=>x.type==='impulse'));
  s.advance(10);assert.equal(s.outcome.result,'won');
});

test('同一速度下前后侧点按得到刹车、加速与偏转，质量和落点都能改变速度',t=>{
  const kick=(point,mass=2)=>{
    const s=scene(t,{...arena,bodies:[{...arena.bodies[0],mass,velocity:[3,0]}],
      rules:[{on:'tap',do:[{pulse:'ball',from:'point',radius:3,strength:4}]}]});
    s.input({on:'tap',point});return s.byId.get('ball').velocity;
  };
  near(kick([6,5])[0],1);near(kick([4,5])[0],5);near(kick([4,5],1)[0],7);
  near(kick([5,6])[1],-2);near(kick([5,4])[1],2);near(kick([1,5])[0],3);
});
test('拖拽从物体起点命中，按住累积微小推力，松开或取消后停止加速',t=>{
  const s=scene(t,{size:[20,10],bodies:[{id:'tile',type:'dynamic',at:[5,5],size:[1,1]}],rules:[
    {on:'drag',a:'tile',do:[{impulse:'self',vector:'drag'}]},
    {on:'hold',key:'KeyA',do:[{force:'tile',vector:[1,0]}]}]});
  const b=s.byId.get('tile');
  s.input({on:'key',key:'KeyA'});s.advance(.5);
  near(b.velocity[0],.5);
  s.input({on:'cancel'});s.advance(.5);near(b.velocity[0],.5);
  s.input({on:'drag',point:[4,2],origin:b.at});near(b.velocity[1],-3);
  const rect={left:20,top:50,width:350,height:175};
  assert.deepEqual(mapPointer(rect,[20,10],195,137.5),[10,5]);
  assert.equal(mapPointer(rect,[20,10],5,50),null);
});
test('受力区筛选、运动障碍、接触触发和延迟动作都用物理时钟',t=>{
  const s=scene(t,{size:[20,10],bodies:[
    {id:'plus',type:'dynamic',at:[4,5],r:.3},{id:'minus',type:'dynamic',at:[5,5],r:.3},
    {id:'zone',type:'sensor',at:[5,5],size:[4,4],zone:[0,3],zoneTarget:'plus'},
    {id:'bar',type:'fixed',at:[8,5],size:[1,1],drift:{by:[2,0],period:2}}],
    rules:[{on:'enter',a:'zone',b:'minus',do:[{impulse:'other',vector:[1,0],delay:.5}]}]});
  s.advance(.5);near(s.byId.get('plus').velocity[1],1.48,.04);
  assert.deepEqual(s.byId.get('minus').velocity,[0,0]);near(s.byId.get('bar').at[0],10);
  assert.equal(s.snapshot().pending,1);
  s.advance(.02);near(s.byId.get('minus').velocity[0],1);
});
test('独立作品不补人物地面，改质量后同一输入改变轨迹，错引用在开局前报错',t=>{
  const game=draft(),name=game.camp.name;
  assert.deepEqual(game.camp.pieces,[]);
  assert.deepEqual(checkDraft(R,name,game),[]);
  const edit=apply(name,game,[{op:'physics',path:['bodies',0,'mass'],value:4}]);
  assert.ok(edit.game,edit.why);assert.equal(game.camp.physics.bodies[0].mass,2);
  const x=g=>{
    const sc=makeScene(R,g.camp);t.after(()=>sc.dispose());
    run(sc,.65,sec=>sec===0?{on:'tap',point:[3,5]}:null);
    return sc.dynamics.byId.get('ball').at[0]-5;
  };
  near(x(game),2*x(edit.game));
  assert.ok(apply(name,game,[{op:'physics',path:['__proto__','a'],value:1}]).why);
  assert.throws(()=>planeLevels({...arena,levels:[{bodies:[{id:'gate',omit:true}]}]}),/gate/);
  assert.throws(()=>draft({...arena,rules:[]}),/结局/);
  const book=capabilityBook();
  assert.deepEqual(findPages(book,['指针世界坐标','弹性反射','二维画布']).map(x=>x.hits[0]),['input2d','dynamics','physics']);
});
test('每关独立复用公共配置，记录按作品隔离，重试保留较低值',t=>{
  const s=scene(t,{...arena,levels:[{}, {bodies:[{id:'ball',at:[2,1]}]}]},1);
  assert.deepEqual(s.byId.get('ball').at,[2,1]);
  assert.deepEqual(arena.bodies[0].at,[5,5]);
  const m=new Map(),store={setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k)};
  const save=planeSave(store,'one',2);
  assert.equal(save.select(1),false);save.finish(4);save.finish(5);save.finish(3);
  assert.equal(save.select(1),true);save.finish(2);
  assert.deepEqual(planeSave(store,'one',2).data,{index:1,completed:2,best:[3,2]});
  assert.equal(planeSave(store,'two',2).data.completed,0);
});

test('重叠形状各自收到绑定的输入，同组一次点按只触发一次，区域外无效',t=>{
  const s=scene(t,{size:[10,10],vars:{panelHits:0,groupHits:0},
    bodies:[{id:'panel',tag:'sensor',type:'sensor',at:[4,4],size:[6,6]},
      {id:'strip',tag:'sensor',type:'sensor',at:[4,4],size:[6,1],zone:[0,1],layer:2},
      {id:'tile',type:'dynamic',at:[4,4],size:[1,1]}],
    rules:[{on:'down',a:'panel',do:[{add:['panelHits',1]}]},
      {on:'down',a:'sensor',do:[{mark:'self'},{add:['groupHits',1]}]},
      {on:'down',a:'tile',do:[{impulse:'self',vector:[3,0]}]}]});
  s.input({on:'down',point:[4,4]});
  assert.deepEqual(s.vars,{panelHits:1,groupHits:1});
  assert.equal(s.byId.get('strip').marked,true);assert.equal(s.byId.get('panel').marked,false);
  near(s.byId.get('tile').velocity[0],3);
  s.input({on:'down',point:[8,9]});assert.deepEqual(s.vars,{panelHits:1,groupHits:1});
});

test('追改拒绝无效阻尼，第二次只改一个字段，作品文件往返不丢物理数据',async()=>{
  const game=draft(),name=game.camp.name;
  let n=0;
  const r=await remake(R,name,game,'只把阻尼改为 1',{answer:async messages=>{
    assert.match(messages[0].content,/physics/);
    if(n)assert.match(messages.at(-1).content,/damping/);
    return {changes:[{op:'physics',path:['bodies',0,'damping'],value:++n===1?-1:1}]};
  }});
  assert.ok(r.game,r.why);assert.equal(n,2);
  const out=workFile({name:game.camp.title,id:name},r.game);
  assert.ok(out.body,out.why);
  const expected=structuredClone(game);expected.camp.physics.bodies[0].damping=1;
  assert.deepEqual(parseWork(out.body).game,expected);
  assert.equal(game.camp.physics.bodies[0].damping,.55);
});
