import test from 'node:test';
import assert from 'node:assert/strict';
import {portraitEye,standsBetween} from '../src/act/portrait.js';

const target=[0,1,0],reach=3;
const open=()=>reach;
test('镜头先看实体，再看画面。常用角度被水晶挡住就换一面',()=>{
  const free=portraitEye({target,toward:0,reach,sweep:open,seen:()=>1});
  assert.equal(free.view,1);
  assert.ok(Math.abs(Math.hypot(...free.eye.map((v,i)=>v-target[i]))-reach)<1e-9);
  // Nothing solid on that side, yet a prop covers everyone standing at x > 0.
  const other=portraitEye({target,toward:0,reach,sweep:open,seen:([x])=>x>0?0:1});
  assert.equal(other.view,1);assert.ok(other.eye[0]<=0);
});
test('四面都近时靠近拍，也不会给一个看不见的镜头',()=>{
  const tight=portraitEye({target,toward:0,reach,sweep:()=>1.4,seen:()=>1});
  assert.ok(tight && Math.hypot(...tight.eye.map((v,i)=>v-target[i]))<1.4);
  const above=portraitEye({target,toward:0,reach,sweep:open,seen:([,y])=>y>2.5?.75:.25});
  assert.equal(above.view,.75);
  assert.equal(portraitEye({target,toward:0,reach,sweep:open,seen:()=>0}),null);
  assert.equal(portraitEye({target,toward:0,reach,sweep:()=>.3,seen:()=>1}),null);
});
test('只有站在镜头和新伙伴中间的人让开',()=>{
  const eye=[0,2,4];
  assert.ok(standsBetween(eye,target,[.2,0,2],.4));
  assert.ok(!standsBetween(eye,target,[2,0,2],.4));
  assert.ok(!standsBetween(eye,target,[0,0,-2],.4));
});
