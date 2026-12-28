import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createComposition} from '../src/act/composition.js';
import {createEvents} from '../src/act/events.js';
import {apply} from '../src/act/rules.js';
import {createBag} from '../src/act/bag.js';
import {createPress} from '../src/act/actions.js';
import {jsonSlot} from '../src/act/storage.js';
import {createWorld} from '../src/act/world.js';

function setup(initial, options={}) {
  const owner={data:initial,writes:0};
  const flow=createComposition({read:()=>owner.data,write:next=>{owner.data=next;owner.writes++;},...options});
  return {flow,owner};
}

test('按能力发出的事件和状态增量组合。预览、拆除、旧档替换与拒绝不会重复提交',()=>{
  const items=new Map([['a',{stack:2}]]),history=[];
  const {flow,owner}=setup({wallet:{gold:20},bag:[],progress:0});
  const off=flow.use({id:'transfer',on:'request',run:({state,event,emit,reject})=>{
    const bag=createBag({state,items,size:1,emit});
    if(!apply([{pay:4},{give:event.item}],{state,bag}))reject('拒绝');
  }});
  const remove=flow.use({id:'counter',on:'got',run:({state,event})=>{state.progress+=event.n;}});
  flow.use({id:'availability',select:s=>s.progress>=2,run:({before,value,emit})=>emit('threshold',{before,value})});
  flow.on('*',e=>history.push([e.type,owner.data.wallet.gold]));
  const submit=options=>flow.dispatch('request',{item:'a'},options);
  assert.equal(submit({preview:true}).state.progress,1);
  assert.equal(owner.writes,0);assert.deepEqual(history,[]);
  assert.ok(submit().committed);
  const original=structuredClone(owner.data);
  const receipt=submit();
  assert.deepEqual(receipt.trace.map(s=>s.rules),[['transfer'],['counter'],['availability'],[]]);
  assert.deepEqual(receipt.trace.map(s=>s.cause),[null,0,1,2]);
  assert.deepEqual(history,[['request',16],['got',16],['request',12],['got',12],['threshold',12]]);
  assert.equal(submit().error,'拒绝');assert.equal(owner.writes,2);assert.equal(history.length,5);
  assert.deepEqual(owner.data,{wallet:{gold:12},bag:[{item:'a',n:2}],progress:2});
  owner.data=original;
  remove();assert.ok(submit().ok);
  assert.equal(owner.data.progress,1);assert.equal(owner.data.wallet.gold,12);
  off();owner.data=original;
  assert.equal(submit().trace[0].rules.length,0);assert.deepEqual(owner.data,original);
});

test('旧输入边界与任意状态可重新连接。只持久化成功操作，旧事件源能脱开',()=>{
  const source=createEvents(),press=createPress(.2),data=new Map();
  const slot=jsonSlot({setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k)},'s');
  const {flow,owner}=setup({steps:[]});
  const disconnect=source.on('edge',e=>flow.dispatch(e.key));
  flow.use({id:'record',on:['tap','hold'],run:({state,event})=>state.steps.push(event.type)});
  flow.use({id:'size',select:s=>s.steps.length,run:({value,emit})=>emit('counted',{value})});
  flow.on('counted',()=>slot.write(owner.data));
  const input=(down,dt)=>{const key=press.step(down,dt);if(key)source.emit('edge',{key})};
  input(true,0);input(false,.1);input(true,0);input(true,.3);input(false,0);
  assert.deepEqual(slot.read().value.steps,['tap','hold']);
  disconnect();input(true,0);input(false,.1);assert.equal(owner.writes,2);
  const world=createWorld(),stop=world.on('step-test',()=>flow.dispatch('tap'));
  world.emit('step-test');stop();world.emit('step-test');
  assert.deepEqual(slot.read().value.steps,['tap','hold','tap']);
});

test('多条路径同一个目标，按注册和排队顺序处理。增删从下一次操作生效',()=>{
  const {flow,owner}=setup({n:0,seen:[]});
  let off;
  flow.use({id:'a',on:'start',run:({state,emit})=>{state.n++;off();emit('later')}});
  off=flow.use({id:'b',on:'later',run:({state})=>{state.n*=3}});
  flow.use({id:'c',select:s=>s.n,run:({state,before,value})=>state.seen.push([before,value])});
  assert.ok(flow.dispatch('start').ok);
  assert.deepEqual(owner.data,{n:3,seen:[[0,1],[1,3]]});
  assert.ok(flow.dispatch('start').ok);
  assert.equal(owner.data.n,4);assert.equal(owner.data.seen.length,3);
  assert.throws(()=>flow.use({id:'a',on:'z',run(){}}),/唯一/);
  assert.throws(()=>flow.use({id:'d',on:'a',select:s=>s,run(){}}),/触发/);
});

test('后续能力拒绝、环路、错误和非法异步都不动原件，失败后还可以继续',()=>{
  for(const problem of [
    ({reject})=>reject('不通过'),
    ({state})=>{state.n++;},
    ({emit})=>emit('again'),
    ()=>{throw Error('断开')},
    async()=>false
  ]){
    const {owner,flow}=setup({n:0},{limit:7});
    let notifications=0;
    flow.on('*',()=>notifications++);
    flow.use({id:'a',on:'start',run:({state,emit})=>{state.n+=1;emit('again')}});
    const off=flow.use({id:'b',on:'again',run:problem});
    const watch=flow.use({id:'c',select:s=>s.n,run:problem});
    const bad=flow.dispatch('start');
    assert.equal(bad.ok,false);assert.deepEqual(bad.events,[]);
    assert.equal(owner.data.n,0);assert.equal(owner.writes,0);assert.equal(notifications,0);
    off();watch();assert.ok(flow.dispatch('start').ok);assert.equal(owner.data.n,1);
  }
});

test('拒绝无效草稿，提交后通知失败另记，其他观察者仍运行',()=>{
  const {owner,flow}=setup({n:1},{validate:s=>s.n>=0});
  flow.use({id:'a',on:'add',run:({state,event})=>{state.n+=event.n}});
  let saved;
  flow.on('add',()=>{throw Error('输出不可用')});flow.on('add',()=>{saved=owner.data.n;});
  assert.equal(flow.dispatch('add',{n:-2}).ok,false);assert.equal(saved,undefined);
  const receipt=flow.dispatch('add',{n:2});
  assert.equal(saved,3);assert.ok(receipt.committed);
  assert.deepEqual(receipt.warnings,['输出不可用']);
  const unsafe=setup({n:1},{copy:s=>s});assert.equal(unsafe.flow.dispatch('a').ok,false);
});

test('真实接触能改变数据，数据能反过来改变同一刚体的运动。移除或拒绝时不施力',async()=>{
  const {default:R}=await import('@dimforge/rapier3d-compat');
  const {createDynamics}=await import('../src/act/dynamics.js');
  await R.init();
  for(const mode of ['connected','detached','rejected']){
    const sim=createDynamics(R,{size:[10,10],bodies:[
      {id:'a',type:'dynamic',at:[2,2],velocity:[4,0],r:.2},
      {id:'b',type:'sensor',at:[3,2],r:.3}
    ]});
    try{
      const {flow,owner}=setup({n:0});
      flow.use({id:'contact',on:'enter',run:({state})=>state.n++});
      const off=flow.use({id:'change',select:s=>s.n,run:({emit,event,value})=>{
        emit('adjust',{ids:[event.a,event.b],dy:value*2});
      }});
      if(mode==='detached')off();
      if(mode==='rejected')flow.use({id:'stop',on:'adjust',run:({reject})=>reject('取消')});
      flow.on('adjust',e=>{
        for(const id of e.ids){
          const body=sim.byId.get(id);
          if(body.dynamic)body.rb.applyImpulse({x:0,y:e.dy,z:0},true);
        }
      });
      const contacts=sim.advance(.2).filter(e=>e.type==='enter');
      assert.equal(contacts.length,1);
      const receipt=flow.dispatch('enter',contacts[0]);
      assert.equal(receipt.committed,mode!=='rejected');
      assert.equal(owner.data.n,mode==='rejected'?0:1);
      sim.advance(.2);
      const [x,y]=sim.byId.get('a').at;
      assert.ok(x>3.5);
      assert.ok(Math.abs(y-(mode==='connected'?2.4:2))<.001);
    }finally{sim.dispose();}
  }
});
