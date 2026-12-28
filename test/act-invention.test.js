// Hand-authored probes for the engine. Real generation records are separate.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { firstGeneration, makeFirst } from '../src/act/first.js';
import { buildInvention } from '../src/act/invention-design.js';
import { rulesSchema } from '../src/act/invention-prompts.js';
import { compileInvention, inspectInvention } from '../src/act/invention.js';
import { apply, checkDraft, remake } from '../src/act/remake.js';
import { playSaveSlot } from '../src/act/parts.js';
import { parseWork, workFile } from '../platform/src/works.js';
import { cleanMeta } from '../src/act/save.js';
import { makeScene, run } from '../src/act/sim.js';
import { reviewExperience } from '../src/act/experience.js';

await R.init();
const circuit = {
  title:'过载', goal:'接线之后切换功率', state:{电流:0}, things:{电芯:'玩家'},
  places:[{name:'线圈',x:0,z:0,look:'水晶'}],
  rules:[
    {name:'接入',at:'线圈',on:'互动',when:['电芯@玩家'],effects:['电芯@线圈','电流+1'],once:true},
    {name:'升压',at:'线圈',on:'互动',when:['电芯@线圈'],effects:['电流+2']},
    {name:'旁路',at:'线圈',on:'互动',when:['电芯@线圈'],effects:['电流+1']},
  ],
  endings:[{result:'败',when:['电流>=3'],text:'熔断'}, {result:'胜',when:['电流=2'],text:'稳定'}]
};
const leap = {
  title:'浮力',goal:'到门边跳起，赶在风停前',state:{风:3,跃起:0},
  places:[{name:'门前',x:0,z:4,look:'门'}],
  rules:[
    {name:'风减',at:'全场',on:'每秒',effects:['风-1']},
    {name:'起飞',at:'门前',on:'跳跃',when:['风>=1'],effects:['跃起+1']},
  ],
  endings:[{result:'胜',when:['跃起>=1'],text:'飞过门框'},{result:'败',when:['风=0'],text:'风停了'}]
};
function stages(data) {
  const {goal,rules,endings,state,...world}=data;
  return [{...world,idea:goal,state:Object.entries(state).map(([name,value])=>({name,value}))},{goal,rules,endings,cannot:[]}];
}
function scene(t,camp,meta) {
  const sc=makeScene(R,camp,{combat:true,meta});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  return [sc,sc.mods.find(m=>m.id==='invention')];
}
const press=sc=>{
  run(sc,.05,()=>({talk:true}));
  run(sc,.05);
};

test('the same object survives a reload, competing transfers settle once, a different choice changes the actual end',t=>{
  const {camp}=buildInvention(circuit);
  assert.deepEqual(camp.plays,[]);
  const [sc,m]=scene(t,camp);
  const log=[];
  sc.world.on('action-result',e=>log.push(e));
  press(sc);
  assert.equal(m.choice().options.length,3);
  m.choose(1); // locked
  assert.ok(m.choice());
  m.choose(0);
  m.choose(0);
  run(sc,.1);
  assert.equal(log.length,1);
  assert.deepEqual(log[0].changes[0],{key:'电芯',from:'玩家',to:'线圈'});
  const saved=cleanMeta(JSON.parse(JSON.stringify(sc.world.meta()))).meta;
  for (const [index,result] of [[0,'lost'],[1,'won']]) {
    const [other,n]=scene(t,camp,structuredClone(saved));
    press(other);
    assert.deepEqual(n.choice().options.map(x=>x.name),['升压','旁路']);
    n.choose(index);
    const output=run(other,.25);
    assert.equal(other.plays.readout().invention.end,result);
    assert.deepEqual(output.flatMap(x=>x.plays || []).map(x=>x.type),['play-'+result]);
    assert.ok(n.choose(0).restartInvention);
    assert.deepEqual(n.readout().values,{电流:0,电芯:'玩家'});
    assert.equal(n.end,null);
  }
});

test('real movement, jumps and elapsed seconds trigger rules without a menu',t=>{
  const {camp}=buildInvention(leap);
  const [sc,m]=scene(t,camp);
  run(sc,3.2); // the clock waits for the first action
  assert.equal(m.readout().values.风,3);
  run(sc,.65,()=>({move:[0,1]}));
  assert.ok(Math.abs(sc.ch.feet[2]-4)<2);
  run(sc,.2,()=>({jump:true}));
  assert.equal(m.end,'won');
  const [slow,late]=scene(t,camp);
  run(slow,.3,()=>({move:[1,0]}));run(slow,3);
  assert.equal(late.end,'lost');
});

test('rolling at a moving target, stopping to read the rules and starting over use real scene time',t=>{
  const game=structuredClone(leap);
  Object.assign(game.places[0],{x:-1,z:1,to:[1,1],seconds:2});
  game.rules[1].on='翻滚';
  const [sc,m]=scene(t,buildInvention(game).camp);
  run(sc,.15,()=>({move:[0,1]}));
  assert.ok(m.shapes()[0].at[0]>-1);
  m.showGuide();
  const tick=m.readout().ticks;
  run(sc,3);
  assert.equal(m.readout().ticks,tick);
  assert.ok(m.choice().restart);
  assert.ok(m.choose(-1).restartInvention);
  assert.equal(m.readout().ticks,0);
  run(sc,.15,()=>({roll:true,move:[0,1]}));
  assert.equal(m.end,'won');
});

test('no card preselection, model repairs conflicts itself, then round trip through the portable format and real edit API',async()=>{
  const [idea,rules]=stages(leap);
  const answers=[idea,{...rules,endings:[{...leap.endings[0],when:['风=3']}]},rules];
  const result=await makeFirst(R,{text:'我想试试飞',key:'test',inventRules:true,fetchImpl:async (_,opts)=>{
    const {messages}=JSON.parse(opts.body);
    assert.doesNotMatch(messages[0].content,/捉宠|塔防|认领|收服|守卫|浮力|起飞/);
    if (answers.length<3) assert.match(messages[0].content,/门前/);
    if (answers.length===1) assert.match(messages.at(-1).content,/开局/);
    return Response.json({choices:[{message:{content:JSON.stringify(answers.shift())}}]});
  }});
  assert.equal(result.calls,3);
  assert.deepEqual(result.game.camp.invention,{...leap,cannot:[]});
  const file=workFile({id:'original',name:'浮力'},result.game);
  const {game}=parseWork(file.body);
  assert.deepEqual(checkDraft(R,'original',game),[]);
  const edit=async(old,of,id,v)=>remake(R,'original',old,'修改规则',{answer:async messages=>{
    assert.ok(messages[1].content.includes(JSON.stringify(old.camp.invention)));
    return {changes:[{op:'invention',of,id,v}]};
  }});
  const one=await edit(game,'state','风',7);
  const two=await edit(one.game,'rules','起飞',{on:'翻滚'});
  assert.equal(two.game.camp.invention.state.风,7);
  assert.equal(two.game.camp.invention.rules[1].on,'翻滚');
  assert.equal(game.camp.invention.rules[1].on,'跳跃');
  assert.deepEqual(two.game.camp.invention.endings,leap.endings);
  assert.notEqual(playSaveSlot('x',one.game.camp),playSaveSlot('x',two.game.camp));
  const three=await edit(two.game,'places','门前',{z:22});
  assert.deepEqual(three.game.camp.invention.rules,two.game.camp.invention.rules);
  assert.deepEqual(three.game.camp.pieces[0].features.at(-1).at,[0,22]);
  assert.ok(three.game.camp.pieces[0].size[1]>two.game.camp.pieces[0].size[1]);
  assert.ok(apply('original',game,[{op:'invention',of:'rules',id:'起飞',v:{effects:['风-1']}}]).why);
  assert.ok(apply('original',game,[{op:'invention',of:'state',id:'__proto__',v:1}]).why);
});

test('the local grammar only contains the names the model invented in this session',()=>{
  const rule=rulesSchema(circuit).properties.rules.items.anyOf[0].properties;
  const effect=new RegExp(rule.effects.items.pattern);
  const when=new RegExp(rule.when.items.pattern);
  for (const s of ['电芯@玩家','电芯@线圈','电流+3','电流-1','电流=-4']) assert.match(s,effect);
  for (const s of ['电芯@玩家=1','电流-0','风+2','电流<=1','电芯@门前']) assert.doesNotMatch(s,effect);
  assert.match('电流>=3',when);
  assert.doesNotMatch('电流+1',when);
});

test('reject unknown grammar, unsupported plans and impossible outcomes without substituting a game',async()=>{
  const ask=answer=>{
    const replies=answer.cannot?[answer]:stages(answer);
    return firstGeneration(R,'全新规则',{inventRules:true,rounds:0,answer:async()=>replies.shift()});
  };
  for (const bad of [{plays:['td']},{script:'a'},{state:{陌生:1}},{state:{风:0,跃起:0}}])
    assert.ok((await ask({...leap,...bad})).why);
  assert.deepEqual((await ask({cannot:['需要操纵重力']})).cannot,['需要操纵重力']);
  const missing={...leap,rules:[{...leap.rules[0],on:'进入',at:'门前'}]};
  assert.ok((await ask(missing)).why);
  const result=inspectInvention(compileInvention(missing));
  assert.ok(result.exhausted && !result.examples.胜);
  const before=buildInvention(leap).camp;
  const simplified=buildInvention({...leap,rules:leap.rules.slice(1),endings:leap.endings.slice(0,1)}).camp;
  assert.ok(reviewExperience(simplified,{}, {before}).changes.some(x=>x.includes('风减')));
  assert.ok((await ask(simplified.invention)).game);
});

// Re-run the actual answers through both generation and physics. This
// deliberately documents a shortcut in the model's work, not a design goal.
test('an unchanged local reply can be won by jumping and rolling, also by standing still, or lost in one action',async t=>{
  const {readFileSync}=await import('node:fs');
  const record=JSON.parse(readFileSync(new URL('../docs/data/acceptance/inventions/round8.json',import.meta.url)));
  let i=0;
  const r=await firstGeneration(R,record.wish,{inventRules:true,answer:async()=>JSON.parse(record.raw[i++])});
  assert.equal(i,record.calls);
  assert.deepEqual(r.game.camp.plays,[]);
  const spec=r.game.camp;
  const final=JSON.parse(record.raw.at(-1));
  assert.deepEqual(spec.invention.rules,final.rules);
  assert.deepEqual(spec.invention.endings,final.endings);
  const [sc,m]=scene(t,spec);
  function go(x,z) {
    for(let j=0;j<120;j++) {
      const dx=x-sc.ch.feet[0],dz=z-sc.ch.feet[2],d=Math.hypot(dx,dz);
      if (d<.55) break;
      run(sc,.05,()=>({move:[dx/d,dz/d]}));
    }
    run(sc,.15);
  }
  go(5,5);run(sc,.05,()=>({jump:true}));run(sc,1.1);
  assert.equal(m.readout().values.当前时间,1);
  go(-5,5);run(sc,.05,()=>({roll:true}));run(sc,1.1);
  assert.equal(m.readout().values.当前时间,2);
  function select([sc,m],index,repeat) {
    for (let j=0;j<repeat;j++) { press(sc);m.choose(index);run(sc,.05); }
    return m.end;
  }
  assert.equal(select([sc,m],0,3),'won');
  assert.equal(select(scene(t,spec),0,5),'won');
  assert.equal(select(scene(t,spec),1,1),'lost');
});

test('a broader ending cannot silently swallow another, even with a large search space',async()=>{
  const {readFileSync}=await import('node:fs');
  const r=JSON.parse(readFileSync(new URL('../docs/data/acceptance/inventions/round12.json',import.meta.url)));
  let i=0;
  const failed=await firstGeneration(R,r.wish,{inventRules:true,rounds:0,answer:async()=>JSON.parse(r.raw[i++])});
  assert.match(failed.why,/先触发/);
  assert.ok(!failed.game);
});
