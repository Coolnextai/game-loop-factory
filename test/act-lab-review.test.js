import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {setImmediate as tick} from 'node:timers/promises';
import {labJobs,develop} from '../scripts/lab-task.mjs';
import {comparison,digest,implementation,library,original,readOnly,requestText,selection,verifyReview,watchOriginal} from '../scripts/lab-review.mjs';
import {archivedBatch,checkSelection,trials} from '../scripts/lab-selection.mjs';
import {message,verdict} from '../platform/lab/review/selection/record.js';
import {checkReport,runReport} from '../scripts/lab-review-cli.mjs';
import {attachReview} from '../scripts/package-lab.mjs';
import {fingerprint,inputs} from '../scripts/lab-usage.mjs';
import {deviation} from '../platform/lab/review/paths.js';

const archive=library();
const samples=['city','bailang','star-net','sea-stitch'].map(key=>archive.works.find(w=>w.key===key));
const read=name=>JSON.parse(fs.readFileSync(new URL('../platform/lab/review/'+name+'.json',import.meta.url),'utf8'));
const saved=()=>read('report');

test('只用独立首稿，不能拿重做、追改或查看源码后的文字充当独立构思',()=>{
  const w=samples[0],from={state:'completed',game:w.game,events:w.events};
  assert.ok(original('renamed',from));
  for(const command of ['original','design/request','thread/fork','comparison','extension','exec']){
    assert.equal(original('renamed',{...from,events:[{command},...w.events]}),undefined);
  }
  assert.equal(original('renamed',{...from,state:'failed'}),undefined);
  assert.throws(()=>original('renamed',{...from,game:{...from.game,design:'改过的文字'}}),/不一致/);
  assert.equal(comparison(samples).data.pairs.length,6);
  assert.equal(comparison(samples,samples[0].key).data.pairs.length,3);
  assert.equal(comparison(samples.slice(1,3)).data.pairs.length,1);
});

test('更换作品编号、标题与排列不改变判断输入。评审不接作者工具、不收既有结论',async()=>{
  const docs=samples.map(w=>({...w,key:'other-'+w.key,title:'标题不入输入'})).reverse();
  const t=comparison(samples),raw=requestText(t);
  assert.equal(raw,requestText(comparison(docs)));
  assert.ok(!Object.hasOwn(t.data,'files'));
  for(const w of samples){
    const single=implementation(w);
    assert.equal(single.data.design,w.design);
    for(const x of samples.filter(x=>w!==x))assert.ok(!requestText(single).includes(x.design));
    assert.ok(!requestText(single).includes(w.game.report));
    for(const p of [t,single]){
      assert.doesNotMatch(p.instruction,/海湾|画圈|提示|跑圈|金线|[A-Z]键|辅助|滑轨/);
      assert.ok(!p.instruction.includes(w.title));
    }
  }
  let closed=false;
  await readOnly(t,{sessionFactory:(...args)=>{
    assert.deepEqual(args,[]);
    return {ask:async messages=>assert.deepEqual(messages,[{role:'user',content:raw}]),close:()=>{closed=true}};
  }});
  assert.ok(closed);
});

test('冻结版真实评审可离线回放，重合与兑现是两项独立结论',()=>{
  const report=saved();
  checkReport(report,archive);
  assert.equal(report.design.pairs.length,6);
  const same=report.design.pairs.filter(p=>p.level==='核心重合');
  assert.equal(same.length,1);
  assert.deepEqual([same[0].a,same[0].b].sort(),['sea-stitch','star-net']);
  const checks=k=>report.reviews.find(r=>r.key===k).checks;
  assert.ok(checks('star-net').some(c=>c.status==='保留'&&c.promise.includes('自由画线')));
  const c=checks('sea-stitch').find(c=>c.promise.includes('无需沿着指定路线'));
  assert.equal(c.status,'部分保留');
  assert.ok(c.sources.some(s=>s.file==='voyage.js'&&s.code.includes('p.x=pos.x')));
  assert.ok(c.sources.some(s=>s.file==='e2e.mjs'));
  assert.equal(c.run,44);
  assert.match(c.counter,/关闭/);
  assert.doesNotMatch(JSON.stringify(report),/threadId|[\/]Users[\/]/);
});

test('公开的独立对照按各自发布时的参与者回放，操作证据要与同一份交付包一致',()=>{
  for(const item of read('../works/index').filter(item=>item.review)){
    const trace=read('../works/'+item.key),{review,activity,game}=trace;
    assert.equal(review.focus,item.key);
    assert.equal(review.reviews.length,1);
    assert.equal(review.reviews[0].key,item.key);
    checkReport(review,archive,trace);
    if(!activity)continue;
    assert.equal(activity.hash,fingerprint(game.pack));
    inputs(activity.steps);
    for(const call of [...activity.start,...activity.play])assert.ok(game.evidence.base.some(m=>m.file===call.file));
  }
});

test('少一对、篡改原话、虚构命令或行号都不采信',()=>{
  const report=saved(),t=comparison(samples);
  const response=result=>JSON.parse(report.replies.find(r=>r.id===result.proof.input).answer);
  for(const edit of [r=>r.pairs.pop(),r=>r.pairs.push(r.pairs[0]),r=>r.pairs[0].left='根本不在构思里的引文']){
    const pair=response(report.design);edit(pair);
    assert.throws(()=>verifyReview(t,JSON.stringify(pair)));
  }
  const row=report.reviews[0],task=implementation(archive.works.find(w=>w.key===row.key));
  for(const edit of [c=>c.run=991991,c=>c.promise='未说出口的决策与取舍',c=>c.evidence[0].to=100000,
    c=>c.evidence[0].file='../invalid',c=>c.evidence=[],c=>c.evidence[1]=c.evidence[0]]){
    const answer=response(row);edit(answer.checks[0]);
    assert.throws(()=>verifyReview(task,JSON.stringify(answer)));
  }
  report.reviews[0].checks[0].control='改过的结论';
  assert.throws(()=>checkReport(report,archive),/不符/);
});

test('存档中的输入对照另算，未出现在提交给评审的文字里',()=>{
  const measurements=read('observation');
  for(const m of measurements){
    const result=saved().reviews.find(w=>w.key===m.key);
    assert.equal(result.snapshot,m.snapshot);
    assert.ok(result.checks.some(c=>c.promise===m.promise));
    if(m.image)assert.ok(fs.existsSync(new URL('../platform/lab/review/'+m.image,import.meta.url)));
    assert.ok(!requestText(implementation(samples.find(w=>w.key===m.key))).includes(m.method));
  }
  const measured=measurements.find(m=>m.groups);
  const offsets=measured.groups.map(({trials})=>{
    const [a,b,c]=trials;
    assert.deepEqual(a.record,b.record);
    assert.equal(a.mode,c.mode);assert.notEqual(b.gap,c.gap);
    return deviation(a.record.line,c.record.line);
  });
  assert.deepEqual(offsets.map(n=>+n.toFixed(2)),[0,.88]);
  assert.equal(deviation([[0,0],[2,0]],[[0,0],[1,0],[2,0]]),0);
  assert.throws(()=>deviation([],[]));
});

// Use the unmodified recorded design and completed work as the event source.
// The side channel uses a simulated transport, no author or model is run.
function replayJob(t,reader){
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'glf-review-'));
  const work=samples[3];
  const jobs=labJobs({directory,reviewFactory:options=>watchOriginal({...options,reader,archive:()=>({works:samples.slice(0,3)})}),
    run:async({emit})=>{
      for(const {command,detail,title,number,code} of work.events){
        if(['snapshot','thread/start','design','exec','exit'].includes(command))emit(command,detail,{title,number,code});
      }
      return work.game;
    }});
  t.after(()=>{jobs.close();fs.rmSync(directory,{recursive:true,force:true});});
  return jobs;
}
test('用首稿和原有回复回放本机流程，先与另外三份比，再独立核对本作的输出',async t=>{
  const report=saved(),current=report.reviews.find(r=>r.key===samples[3].key);
  const answer=result=>report.replies.find(r=>r.id===result.proof.input).answer;
  const jobs=replayJob(t,async task=>{
    if(task.kind==='implementation')return answer(current);
    const raw=JSON.parse(answer(report.design));
    raw.pairs=raw.pairs.filter(p=>task.data.pairs.some(([a,b])=>a===p.a&&b===p.b));
    return JSON.stringify(raw);
  });
  const id=jobs.create('',undefined,true);await tick();await tick();
  const state=jobs.review(id);
  assert.deepEqual(state.issues,[]);
  assert.deepEqual(state.pending,[]);
  assert.equal(state.design.pairs.length,3);
  assert.ok(state.design.pairs.every(p=>[p.a,p.b].includes('@current')));
  assert.deepEqual(state.reviews,[{...current,key:'@current'}]);
  assert.equal(state.replies.length,2);
  assert.ok(!jobs.get(id).events.some(e=>e.detail?.includes('核心重合')));
  assert.equal(jobs.get(id).state,'completed');
  const trace={state:'completed',events:samples[3].events,game:samples[3].game};
  const published=runReport(samples[3].key,trace,state,archive);
  checkReport(published,archive,trace);
  assert.equal(published.reviews.length,1);
  assert.equal(published.design.pairs.length,3);
  assert.doesNotMatch(JSON.stringify(published),/threadId|@current/);
  const key=samples[3].key,rows=[{key:'other'},{key,title:samples[3].title}],enriched={...trace,review:published};
  assert.deepEqual(attachReview(key,trace,enriched,rows),[rows[0],{...rows[1],review:true}]);
  assert.throws(()=>attachReview(key,{...trace,events:trace.events.slice(1)},enriched,rows));
  assert.throws(()=>attachReview(key,trace,enriched,rows.slice(0,1)));
  assert.throws(()=>attachReview(key,enriched,enriched,rows));
});
test('可选的构思对照只控制是否进入开发，不给作者透题，默认仍边开发边对照',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'glf-screen-'));
  let resolve;
  const prompts=[];
  const jobs=labJobs({directory,reviewFactory:({done})=>({
    design:()=>new Promise(ok=>{resolve=ok;}),complete:done,stop:done
  }),run:options=>develop({...options,boxFactory:async()=>({close(){},finish:async()=>({})}),
    sessionFactory:()=>({close(){},ask:async([{content}])=>{
      prompts.push(content);return JSON.stringify({title:'独立稿',design:'原话'});
    }})})});
  t.after(()=>{jobs.close();fs.rmSync(directory,{recursive:true,force:true});});
  assert.throws(()=>jobs.create('',undefined,false,true),/先对照/);
  for(const [screen,level,build] of [[true,'核心重合',false],[true,'证据不足',false],[true,'局部相通',true],[false,'核心重合',true]]){
    prompts.length=0;
    const id=jobs.create('',undefined,true,screen);await tick();
    assert.equal(prompts.length,screen?1:2);
    resolve({pairs:[{level,shared:'比对材料不得交给创作会话'}]});await tick();
    assert.equal(jobs.get(id).state,build?'completed':'failed');
    assert.equal(prompts.length,build?2:1);
    assert.doesNotMatch(prompts.join(''),/比对材料不得交给创作会话|核心重合|局部相通/);
  }
});
test('只存构思的对照可回放，停稿不混入作品库，也不能篡改首稿',()=>{
  for(const key of ['xiu-chao','needle-draft','mend-night']){
    const trace=read('../works/'+key);
    assert.equal(trace.state,'failed');
    assert.equal(trace.game,undefined);
    assert.equal(trace.review.designOnly,true);
    assert.equal(trace.review.reviews.length,0);
    assert.equal(trace.review.design.pairs.filter(p=>p.level==='核心重合').length,2);
    assert.ok(!archive.works.some(w=>w.key===key));
    checkReport(trace.review,archive,trace);
    trace.events.find(e=>e.command==='design').detail+='另一份原文';
    assert.throws(()=>checkReport(trace.review,archive,trace));
  }
});
test('整批独立选稿，只把所选序号交回作者。单独启用不因共用操作停稿，也不回退首选',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'glf-rank-'));
  const prompts=[],seen=[];
  const choices=[3,1,2,4].map(n=>({title:'题目'+n,design:'独立稿'+n}));
  let pick='C4';
  const jobs=labJobs({directory,ranked:true,reviewFactory:({done})=>({
    async select(rows,wish){
      assert.deepEqual(rows,choices);
      assert.equal(wish,'有意保留原操作');
      return {pick,proof:{input:'第一轮'},why:'独立判断',rows:[{id:'C4',title:rows[1].title,ref:digest(rows[1].design)}]};
    },
    async design(title,design){seen.push(design);return {pairs:[{level:'核心重合'}]};},
    complete:done,stop:done
  }),run:options=>develop({...options,boxFactory:async()=>({close(){},finish:async()=>({})}),
    sessionFactory:()=>({close(){},ask:async([{content}])=>{
      prompts.push(content);return prompts.length===1?JSON.stringify({choices}):'交付';
    }})})});
  t.after(()=>{jobs.close();fs.rmSync(directory,{recursive:true,force:true});});
  const id=jobs.create(' 有意保留原操作 ',undefined,true);await tick();
  assert.deepEqual(seen,['独立稿1']);
  assert.equal(jobs.get(id).state,'completed');
  assert.equal(jobs.get(id).events.filter(e=>e.command==='design').length,1);
  assert.deepEqual(JSON.parse(jobs.get(id,0,true).design),choices[1]);
  assert.equal(prompts.length,2);
  assert.match(prompts[1],/第 2 位/);
  assert.doesNotMatch(prompts.join(''),/核心重合|独立判断|旧作|C4|彼此完全不同/);
  assert.throws(()=>jobs.create('',undefined,false,false,true),/独立对照/);
  pick=null;
  prompts.length=0;
  const noPick=jobs.create('有意保留原操作',undefined,true);await tick();
  assert.equal(jobs.get(noPick).state,'failed');
  assert.match(jobs.get(noPick).events.at(-1).detail,/保留全部候选/);
  assert.equal(prompts.length,1);
});
test('未选评审没有额外调用，已选时评审不拦交付、不能改稿、可单独停止',async t=>{
  const tasks=[];
  const jobs=replayJob(t,(task,{signal})=>new Promise((resolve,reject)=>{
    tasks.push(task);signal.addEventListener('abort',()=>reject(Error('停止')),{once:true});
  }));
  const first=jobs.create('');await tick();await tick();
  assert.equal(jobs.review(first),null);assert.equal(tasks.length,0);
  const id=jobs.create('',undefined,true);await tick();await tick();
  assert.equal(jobs.get(id).state,'completed');
  assert.equal(jobs.get(id,0,true).design,samples[3].game.design);
  assert.equal(jobs.get(id,0,true).pack.js,samples[3].game.pack.js);
  assert.equal(tasks.length,2);
  assert.equal(tasks[0].data.pairs.length,3);
  assert.equal(jobs.review(id).pending.length,2);
  jobs.stopReview(id);await tick();
  assert.equal(jobs.review(id).pending.length,0);
  assert.equal(jobs.get(id).state,'completed');
  assert.ok(!jobs.get(id).events.some(e=>e.command==='reject'));
});
test('评审报错也不会让作者重做或覆盖作品',async t=>{
  const jobs=replayJob(t,async()=>{throw Error('评审不可用')});
  const id=jobs.create('',undefined,true);await tick();await tick();
  assert.equal(jobs.review(id).issues.length,2);
  assert.equal(jobs.get(id).state,'completed');
  assert.ok(jobs.get(id).events.every(e=>!e.detail?.includes('评审不可用')));
});

test('每次独立评审只收到该次的意愿和匿名正文，调换作者原排序或载入顺序不改变输入',()=>{
  const batch=archivedBatch('whale-express'),report=read('selection/report');
  assert.deepEqual(batch.peers.map(w=>w.key).sort(),samples.map(w=>w.key).sort());
  const wishes=report.groups.map(g=>g.wish);
  const tasks=trials(batch,wishes);
  assert.equal(tasks.length,4);
  checkSelection(report,batch);
  const flipped={choices:batch.choices.toReversed(),peers:batch.peers.toReversed()};
  checkSelection(report,flipped);
  for(const [i,task] of tasks.entries()){
    const raw=requestText(task),group=report.groups[i%2],round=group.rounds[Math.floor(i/2)];
    assert.equal(raw,message(report,group,round));
    assert.equal(raw,requestText(trials(flipped,wishes)[i]));
    assert.deepEqual(Object.keys(task.data),['wish','candidates','history']);
    assert.deepEqual(Object.values(task.data.candidates).sort(),batch.choices.map(c=>c.design).sort());
    for(const w of [...batch.choices,...batch.peers])assert.ok(!raw.includes(w.title));
    const result=verifyReview(task,round.answer);
    assert.equal(result.rows.length,4);
    assert.equal(result.pairs.length,6);
    assert.ok(result.rows.every(r=>r.vs.length===4));
    assert.equal(result.rows.find(r=>r.id===result.pick).title,verdict(report,round).names[result.pick]);
    assert.equal(requestText(task).replace(group.wish,'<要求>'),
      requestText(tasks[i^1]).replace(wishes[1-i%2],'<要求>'));
  }
  for(const group of report.groups){
    const [a,b]=group.rounds.map(r=>verdict(report,r));
    assert.equal(a.index,b.index);
    assert.notEqual(a.pick,b.pick);
    assert.deepEqual(group.rounds[0].order.toReversed(),group.rounds[1].order);
  }
  const [first,next]=report.groups.map(g=>verdict(report,g.rounds[0]));
  assert.notEqual(first.index,next.index);
  assert.doesNotMatch(JSON.stringify(report),/threadId|[\/]Users[\/]/);
  report.groups[0].rounds[0].order.reverse();
  assert.throws(()=>checkSelection(report,batch),/不符/);
});

test('支持其他批次和无旧作，拒绝漏稿、虚构引文、少配对、重复或错选，允许明确不选',()=>{
  const {choices,peers}=archivedBatch('whale-express');
  const [group]=read('selection/report').groups,task=selection(choices,peers,group.wish);
  for(const change of [
    r=>r.rows.pop(),r=>r.rows[1].id=r.rows[0].id,r=>r.rows[0].vs.pop(),r=>r.pairs.pop(),
    r=>r.pairs[0]={...r.pairs[1],a:r.pairs[1].b,b:r.pairs[1].a},
    r=>r.rows[0].quote='并不在原始资料中的文字',r=>r.pick='H1'
  ]){
    const answer=JSON.parse(group.rounds[0].answer);
    change(answer);
    assert.throws(()=>verifyReview(task,JSON.stringify(answer)));
  }
  const pair=selection(samples.slice(0,2),[],'沿用我指定的视角');
  const answer={rows:Object.entries(pair.data.candidates).map(([id,s])=>({
    id,quote:s.slice(0,16),action:'待核',loop:'待核',systems:'待核',fit:'待核',vs:[]})),
    pairs:[{a:'C2',b:'C1',delta:'资料不足'}],pick:null,why:'证据不足',limit:'只有构思'};
  assert.equal(verifyReview(pair,JSON.stringify(answer)).pick,null);
  assert.throws(()=>selection([choices[0],choices[0]],peers,'比较'),/重复/);
});

test('以存档回放整批选稿到交付对照，回传的稿号须与实际采用的原文一致',async t=>{
  const key='whale-express',trace=read('../works/'+key),{choices,peers}=archivedBatch(key);
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'glf-selection-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  // Simulated handoff only. Reuse the completed release for the matching
  // selection to exercise the export path without creating a game.
  const record=read('selection/report');
  const group=record.groups.find(g=>{
    const {names,pick}=verdict(record,g.rounds[0]);
    return names[pick]===trace.game.title;
  });
  const replies=[...trace.review.replies,{id:group.rounds[0].proof.input,answer:group.rounds[0].answer}];
  let completed;
  const finished=new Promise(resolve=>{completed=resolve;});
  const reviewer=watchOriginal({directory,archive:()=>({works:peers}),done:completed,
    reader:async task=>replies.find(r=>r.id===digest(requestText(task))).answer});
  const ballot=await reviewer.select(choices,group.wish);
  assert.equal(ballot.rows.find(r=>r.id===ballot.pick).title,trace.game.title);
  const start=trace.events.find(e=>e.command==='start');
  start.detail=group.wish;
  trace.events.splice(trace.events.findIndex(e=>e.command==='design'),0,
    {command:'selection',title:trace.game.title,detail:ballot.proof.input});
  await reviewer.design(trace.game.title,trace.events.find(e=>e.command==='design').detail);
  reviewer.complete(trace.game,trace.events);
  await finished;
  const state=JSON.parse(fs.readFileSync(path.join(directory,'review.json'),'utf8'));
  assert.deepEqual(state.issues,[]);
  const output=runReport(key,trace,state,archive);
  assert.deepEqual(output.selection,ballot);
  checkReport(output,archive,trace);
  const marker=trace.events.find(e=>e.command==='selection');
  marker.title='误选';
  assert.throws(()=>checkReport(output,archive,trace),/不符/);
});
