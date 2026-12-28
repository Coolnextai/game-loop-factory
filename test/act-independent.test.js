import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createBag} from '../src/act/bag.js';
import {createBag as legacyBag} from '../src/act/items.js';
import {createEvents} from '../src/act/events.js';
import {emptyMeta,startMeta} from '../src/act/meta.js';
import {emptyMeta as legacyMeta,createWorld} from '../src/act/world.js';
import {createShop} from '../src/act/shop.js';
import {quoteTrade} from '../src/act/exchange.js';
import {jsonSlot} from '../src/act/storage.js';
import {apply,canApply} from '../src/act/rules.js';
import {receiveSave} from '../scripts/lab-image/player.mjs';

test('原导出与独立入口用同一份实现，单用时不加载寻路或场景',async()=>{
  assert.equal(createBag,legacyBag);assert.equal(emptyMeta,legacyMeta);
  const {metafile}=await build({entryPoints:['items','save','world','bag','exchange','storage','events','controller'].map(n=>'src/act/'+n+'.js'),
    bundle:true,metafile:true,platform:'browser',format:'iife',write:false,outdir:'unused'});
  assert.ok(!Object.keys(metafile.inputs).some(f=>/\/(combat|nav|level)\.js$/.test(f)));
  assert.deepEqual(startMeta({start:{gold:9}}).wallet,{gold:9});
});

test('统一发事件，批量购入先写库存和钱，听众重入也不能超卖',()=>{
  const seen=[];
  const {on,emit}=createEvents(e=>seen.push('record '+e.type));
  const off=on('a',()=>{off();emit('b');});
  on('*',e=>seen.push(e.type));emit('a');emit('a');
  assert.deepEqual(seen,['record a','record b','b','a','record a','a']);
  const world=createWorld({items:[{id:'a',name:'A',kind:'material',value:3,stack:2}]});
  world.state.wallet.gold=10;
  const shop=createShop({person:{id:'p',shop:{stock:[{item:'a',n:2}]}},world});
  let calls=0;
  world.on('got',()=>{calls++;assert.equal(world.state.wallet.gold,4);assert.equal(shop.buy('a'),'卖完了');});
  assert.equal(shop.buy('a',2),'');assert.equal(calls,1);assert.equal(world.bag.count('a'),2);
  assert.equal(world.state.counts['got:a'],2);
});

test('混合效果先验证依赖和执行顺序，错误不扣钱也不改持有物',()=>{
  const state={wallet:{gold:20},bag:[]},list=[{pay:4},{give:'a'}];
  assert.equal(canApply(list,{state}),false);
  assert.throws(()=>apply(list,{state}),/need a bag/);
  const bag=createBag({state,size:1,items:new Map([['a',{}],['b',{}]])});
  assert.ok(bag.give('b'));
  for(const effects of [list,[...list,{take:'b'}],[{pay:4},{flag:'later'}],[{pay:4},{pay:17}],[{pay:4},{give:'unknown'}]]){
    assert.equal(apply(effects,{state,bag}),false);
    assert.deepEqual(state,{wallet:{gold:20},bag:[{item:'b',n:1}]});
  }
  assert.ok(apply([{take:'b'},...list],{state,bag}));
  assert.deepEqual(state,{wallet:{gold:16},bag:[{item:'a',n:1}]});
});

test('同一报价接槽位和字典，保留逐件浮价、整单或部分成交和存取后的下一笔',()=>{
  const store=new Map(),slot=jsonSlot({getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},'turn');
  for(const slots of [false,true]){
    let state={gold:10,left:6,units:{a:0},bag:[]};
    const run=(partial,capacity=2)=>{
      const bag=slots?createBag({state,size:1,items:new Map([['a',{stack:capacity}]])}):null;
      const plan=quoteTrade({quantity:3,stock:state.left,funds:state.gold,price:i=>3+i,
        fits:n=>bag?bag.fits([['a',n]]):state.units.a+n<=capacity,partial});
      if(plan.n){
        if(bag)assert.ok(bag.give('a',plan.n));else state.units.a+=plan.n;
        state.left-=plan.n;state.gold-=plan.total;
      }
      return plan;
    };
    assert.equal(run(false).n,0);assert.equal(state.gold,10);
    assert.deepEqual(run(true,3),{n:2,total:7,reason:'funds'});
    assert.ok(slot.write(state).ok);
    state=slot.read().value;const before=structuredClone(state);
    assert.equal(run(true).reason,'capacity');assert.deepEqual(state,before);
    assert.equal(state.gold,3);assert.equal(state.left,4);
  }
  assert.deepEqual(quoteTrade({quantity:2,stock:1,price:2}),{n:0,total:0,reason:'stock'});
  assert.equal(quoteTrade({quantity:2,partial:true,price:i=>i?NaN:1}).n,0);
});

test('旧 JSON 原样读写，迁移不覆盖，坏档、超额与未确认可识别',async()=>{
  let text='{"x":7}';
  const store={getItem:()=>text,setItem:(_,s)=>{text=s}};
  const slot=jsonSlot(store,'s',{migrate:v=>v.x?{n:v.x}:v,validate:v=>Number.isInteger(v.n)});
  assert.deepEqual(slot.read(),{ok:true,value:{n:7}});assert.equal(text,'{"x":7}');
  assert.equal(slot.write({}).ok,false);assert.equal(text,'{"x":7}');
  text='{';assert.equal(slot.read().error,'invalid');
  store.flush=async()=>{throw Error('not saved')};
  assert.equal((await slot.commit({n:8})).error,'storage');
  const replies=[],source={postMessage:m=>replies.push(m)},frame={contentWindow:source};
  const e={source,origin:'null',data:{id:4,type:'glf-save',data:{s:'old'}}};
  receiveSave({...e,origin:'https://other.example'},frame,store,'key');
  receiveSave({...e,source:{}},frame,store,'key');assert.equal(replies.length,0);
  receiveSave(e,frame,store,'key');assert.equal(replies[0].ok,true);
  e.data.data.s='x'.repeat(524288);receiveSave(e,frame,store,'key');
  assert.equal(replies[1].ok,false);assert.equal(text,'{"s":"old"}');
});
