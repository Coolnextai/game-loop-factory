import { test } from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene,run,DT } from '../src/act/sim.js';
import { fAction } from '../src/act/mods/index.js';
import { assemble } from '../src/act/creation.js';
import { checkDraft } from '../src/act/remake.js';
import { FIRST_LEVEL } from '../src/act/first-example.js';
await R.init();

const object=(id,at,end,props={})=>({kind:'object',id,at,size:[1,1,1],initial:'a',states:{a:{},b:end},...props});
const game=(pieces,responses)=>assemble({camp:{pieces,responses},how:'试验',endless:true},{title:'试验'});
function scene(t,pieces,responses,spawn) {
  const g=game(pieces,responses);
  if(spawn)g.camp.spawn=spawn;
  assert.deepEqual(checkDraft(R,FIRST_LEVEL,g),[]);
  const s=makeScene(R,g.camp,{combat:true});
  t.after(()=>{s.cb.nav.dispose();s.phys.world.free();});
  const mod=id=>s.mods.find(m=>m.id===id);
  return Object.assign(s,{objects:mod('objects'),result:mod('responses'),get:id=>mod('objects').byId.get(id)});
}
const change=(change,state='b',duration=0)=>({change,state,duration});
const forward=()=>({move:[0,1]});

test('a hand action moves the real collider into another object, opening a blocked path only on contact',t=>{
  const pieces=[object('x',[1,0,1],{at:[5,0,1],yaw:90,use:false},{use:'发出'}),
    object('y',[4,0,1],{color:'#ffeedd'}),object('z',[0,0,3],{solid:false,visible:false},{size:[8,4,.5]})];
  const rules=[{on:'interact',match:{id:'x'},effects:[change('$self','b',1)]},
    {on:'contact',match:{id:'x',other:'y'},effects:[change('$other')]},
    {on:'changed',match:{id:'y',state:'b'},when:{object:'z',state:'a'},effects:[change('z')]}];
  const s=scene(t,pieces,rules);
  run(s,.1);
  assert.equal(fAction(s.mods),'发出');
  run(s,.2,()=>({talk:true}));
  assert.ok(s.get('x').at[0]>1 && s.get('x').at[0]<2);
  assert.equal(s.get('y').state,'a');
  assert.equal(s.phys.ray([0,1,0],[0,0,1],5).id,'z');
  run(s,.45);
  assert.equal(s.get('y').color,'#ffeedd');
  assert.equal(s.objects.shapes().length,2);
  assert.equal(s.phys.ray([0,1,0],[0,0,1],5),null);
  run(s,1,forward);
  assert.ok(s.ch.feet[2]>3);
  assert.ok(Math.abs(s.get('x').collider.rotation().y-Math.SQRT1_2)<.001);
  s.objects.reset();s.result.reset();s.phys.step(DT);
  assert.equal(s.objects.shapes().length,3);
  assert.equal(s.phys.ray([0,1,0],[0,0,1],5).id,'z');
  const untouched=scene(t,pieces,rules.slice(1));
  run(untouched,1.4,forward);
  assert.ok(untouched.ch.feet[2]<2.8);
  assert.equal(untouched.get('z').state,'a');
});

test('a real melee hit affects only nearby bodies of a given property, completion does not retrigger itself',t=>{
  const pieces=[object('a',[0,0,1.4],{size:[1,3,1]},{hit:true}),...[2,6].map((x,i)=>object('n'+i,[x,0,1.4],{at:[x,2,1.4]},{tag:'charged'}))];
  const s=scene(t,pieces,[
    {on:'struck',match:{id:'a'},effects:[change('a')]},
    {on:'changed',match:{id:'a'},effects:[change({tag:'charged',near:'a',radius:3}),change('a')]},
    {on:'changed',match:{id:'n0'},result:'won'}]);
  let n=0;s.world.on('changed',()=>n++);
  run(s,.8,()=>({attack:true}));
  assert.equal(s.result.end,'won');
  assert.equal(s.get('n1').at[1],0);
  assert.equal(s.get('n0').at[1],2);
  assert.equal(s.phys.ray([0,5,1.4],[0,-1,0],6).point[1],3);
  assert.equal(n,2);
});

test('a moving support carries the player, and sensors see entry and separation once per crossing',t=>{
  const s=scene(t,[object('m',[0,0,0],{at:[4,0,0]},{size:[2,.1,2]}),
    object('sense',[2,0,0],{},{solid:false,size:[1,2,1]})],[
    {on:'footing',match:{id:'m'},effects:[change('m','b',1)]},
    {on:'contact',match:{id:'sense',other:'hero'},effects:[{flag:'on'}]},
    {on:'separate',match:{id:'sense',other:'hero'},when:{flag:'on'},result:'won'}],[0,.5,0]);
  run(s,1.6);
  assert.ok(s.ch.feet[0]>3.8,JSON.stringify(s.ch.feet));
  assert.equal(s.result.end,'won');
});

test('reject nonexistent states, actions and targets before play and allow intentional simple decoration',()=>{
  const draft=rule=>checkDraft(R,FIRST_LEVEL,game([object('a',[0,0,2],{})],rule?[rule]:[]));
  assert.deepEqual(draft(),[]);
  for(const r of [{on:'interact',match:{id:'a'},result:'won'}, {on:'changed',match:{id:'ghost'},result:'won'},
    {on:'elapsed',seconds:1,effects:[change('a','absent')]},{on:'elapsed',seconds:1,effects:[change('$other')]},
    {on:'elapsed',seconds:1,when:{object:'a',state:'unknown'},result:'won'}]) assert.ok(draft(r).length,JSON.stringify(r));
});

test('editing one pose and one transition is local, survives serialization and changes the actual motion',async t=>{
  const {apply,firstPrompt}=await import('../src/act/remake.js');
  const before=game([object('p',[0,0,2],{at:[0,0,5]},{use:'移开'})],[{on:'interact',match:{id:'p'},effects:[change('p','b',1)]}]);
  assert.match(firstPrompt(FIRST_LEVEL,before,'改动作'),/移开/);
  const after=apply(FIRST_LEVEL,before,[{op:'object',id:'p',state:'b',set:{at:[4,0,2]}},{op:'transition',rule:0,effect:0,set:{duration:2}}]);
  assert.ok(after.game,after.why);
  assert.equal(before.camp.responses[0].effects[0].duration,1);
  assert.deepEqual(before.camp.pieces.at(-1).states.b.at,[0,0,5]);
  const {pieces,responses}=JSON.parse(JSON.stringify(after.game.camp));
  const s=scene(t,pieces,responses);
  run(s,1,()=>({talk:true}));
  assert.ok(Math.abs(s.get('p').at[0]-2)<.05);
  assert.equal(s.get('p').state,'a');
});
