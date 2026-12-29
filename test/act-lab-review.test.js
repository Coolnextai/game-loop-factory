import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {setImmediate as tick} from 'node:timers/promises';
import {labJobs} from '../scripts/lab-task.mjs';
import {comparison,implementation,library,original,readOnly,requestText,verifyReview,watchOriginal} from '../scripts/lab-review.mjs';
import {checkReport} from '../scripts/lab-review-cli.mjs';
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
