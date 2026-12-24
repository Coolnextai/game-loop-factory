import test from 'node:test';
import assert from 'node:assert/strict';
import {createSteady} from '../src/act/steady.js';
import {portraitEye} from '../src/act/portrait.js';

const box=()=>{const m=new Map();return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};

test('一帧出错只丢这一帧：下一帧照走，同一句话只说一次',()=>{
  const said=[];let recovered=0,ran=0;
  const steady=createSteady({say:w=>said.push(w),recover:()=>{recovered++;throw Error('收拾也失败');}});
  for(let i=0;i<5;i++)steady.frame(()=>{ran++;if(i===1||i===2)throw Error('没有这个网格');});
  assert.equal(ran,5);assert.equal(steady.faults,2);assert.equal(recovered,2);
  assert.equal(said.length,1);assert.match(said[0],/没有这个网格/);
});
test('画面那一段出错，同一帧后面的界面照样更新',()=>{
  let hud=0;const steady=createSteady();
  assert.equal(steady.frame(()=>{steady.guard('画面',()=>{throw Error('x');});hud++;}),false);
  assert.equal(hud,1);
});
test('停住的那一步，下次打开说得出来；正常走过去或主动离开就不留',()=>{
  const store=box();
  const first=createSteady({store,settle:3});
  assert.equal(first.stopped,null);
  first.frame(()=>{first.mark('收服');first.trace('存档');first.trace('找镜头');});
  // The page dies here: the frame after never comes.
  const second=createSteady({store,settle:3});
  assert.equal(second.stopped,'收服 · 找镜头');
  assert.equal(createSteady({store}).stopped,null,'只说一次');
  second.mark('收服');for(let i=0;i<3;i++)second.frame(()=>second.trace('画面'));
  assert.equal(second.step,null);assert.equal(store.m.size,0);
  second.mark('收服');second.clear();
  assert.equal(createSteady({store}).stopped,null);
});
test('存储满了或被禁用，主循环不受影响',()=>{
  const bad={getItem(){throw Error('no');},setItem(){throw Error('full');},removeItem(){throw Error('no');}};
  const steady=createSteady({store:bad});let n=0;
  steady.mark('收服');assert.ok(steady.frame(()=>n++));assert.equal(n,1);
});
test('找镜头有时限：到点就用目前最好的角度，一个都没有就不拉近',()=>{
  const target=[0,1,0];let left=3,asked=0;
  const some=portraitEye({target,toward:0,reach:3,sweep:()=>3,seen:()=>{asked++;return .5;},late:()=>left--<=0});
  assert.equal(asked,3);assert.ok(some.view===.5);
  assert.equal(portraitEye({target,toward:0,reach:3,sweep:()=>3,seen:()=>1,late:()=>true}),null);
});
