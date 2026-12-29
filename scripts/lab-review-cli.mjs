// Explicit, local research run. No model is invoked by the site build or replay.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {library,comparison,selection,implementation,requestText,readOnly,digest,verifyReview,original} from './lab-review.mjs';
import {independentRun} from '../platform/lab/trace.js';

export async function collect(tasks,dir,signal){
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const queue=[...tasks];
  async function runner(){
    while(queue.length&&!signal.aborted){
      const task=queue.shift(),prompt=requestText(task),hash=digest(prompt);
      const name=task.kind==='implementation'?task.docs[0].key:task.kind;
      const file=path.join(dir,hash+'.json');
      if(fs.existsSync(file)){console.log(name,'已有本次输入的记录');continue;}
      console.log(name,'只读评审',hash);
      const trace=[];
      const answer=await readOnly(task,{signal,onTrace:event=>{
        if(event.command==='thread/started'){
          console.log(name,event.threadId,event.model,event.effort);
          trace.push(event);
        }else if(event.command==='turn/completed')trace.push(event);
      }});
      fs.writeFileSync(file,JSON.stringify({prompt,answer,trace}),{mode:0o600,flag:'wx'});
      console.log(name,'收到回复',answer.length);
    }
  }
  await Promise.all([runner(),runner()]);
}

export function replay({works,excluded,focus,designOnly,events},lookup){
  const replies=[],instructions={};
  function verify(task){
    const prompt=requestText(task),id=digest(prompt);
    const answer=lookup(id,prompt);
    const result=verifyReview(task,answer);
    instructions[task.kind]=task.instruction;
    replies.push({id,answer});
    return result;
  }
  const earlier=[];
  let ballot;
  if(focus&&events){
    const marker=events.find(e=>e.command==='selection');
    let choices;
    try{choices=JSON.parse(events.find(e=>e.command==='message').detail).choices;}catch{}
    if(marker&&!Array.isArray(choices))throw Error('缺少选稿原文');
    if(Array.isArray(choices)){
      const selected=works.find(w=>w.key===focus);
      const rank=choices.findIndex(c=>c.title===selected.title&&c.design===selected.design);
      if(rank<0)throw Error('采用的构思不在原始回复中');
      if(marker){
        const wish=events.find(e=>e.command==='start')?.detail;
        ballot=verify(selection(choices,works.filter(w=>w!==selected),wish));
        const winner=ballot.rows.find(r=>r.id===ballot.pick);
        if(marker.detail!==ballot.proof.input||marker.title!==selected.title||winner?.ref!==digest(selected.design)||
          events.indexOf(marker)>events.findIndex(e=>e.command==='design'))throw Error('选稿与实际采用的构思不符');
      }else for(const choice of choices.slice(0,rank)){
        // Historical releases used the author's preference order.
        const result=verify(comparison(works.map(w=>w===selected?{key:focus,title:choice.title,design:choice.design}:w),focus));
        if(!result.pairs.some(p=>p.level==='核心重合'))throw Error('跳过了没有重合的优先方案');
        earlier.push(result);
      }
    }
  }
  const design=verify(comparison(works,focus));
  const targets=focus?works.filter(w=>w.key===focus):works;
  const reviews=designOnly?[]:targets.map(w=>verify(implementation(w)));
  const report={version:1,excluded,design,reviews,instructions,replies,...(focus?{focus}:{}),...(designOnly?{designOnly:true}:{}),
    ...(earlier.length?{earlier}:{}),...(ballot?{selection:ballot}:{})};
  return publicReview(report);
}

export function publicReview(report){
  if(/sk-[a-z0-9_-]{16,}|(?:github_pat_|ghp_)[a-z0-9_]{12,}|Bearer [a-z0-9]{12,}|BEGIN [A-Z ]*PRIVATE KEY|[\\/]Users[\\/]|"threadId":/i.test(JSON.stringify(report)))
    throw Error('评审有私有信息，未导出');
  return report;
}

// Reconstruct both inputs from the archived work. Never forward local
// thread identities or overwrite the earlier all-pairs report.
export function runReport(key,trace,state,archive=library()){
  if(!/^[a-z0-9-]{1,48}$/.test(key)||!state?.design||state.pending?.length)
    throw Error('独立对照尚未完成');
  const designOnly=trace.state==='failed'&&!trace.game&&trace.events.at(-1)?.command==='failed';
  const first=trace.events.find(e=>e.command==='design');
  const action=trace.events.find(e=>e.command==='exec');
  if(action&&trace.events.indexOf(action)<trace.events.indexOf(first))throw Error('首稿前已有操作');
  const current=designOnly?{key,title:first?.title,design:first?.detail}:original(key,trace);
  if(!current?.design||!independentRun(trace.events)||state.design.works.filter(w=>w.key==='@current').length!==1)
    throw Error('没有可核实的独立首稿');
  const works=state.design.works.map(w=>w.key==='@current'?current:archive.works.find(x=>x.key===w.key));
  if(works.includes(undefined)||new Set(works.map(w=>w.key)).size!==works.length)
    throw Error('对照来源缺失或重复');
  const report=replay({works,focus:key,designOnly,events:trace.events},id=>{
    const raw=state.replies.find(r=>r.id===id);
    if(!raw)throw Error('原稿、交付或评审输入已变化');
    return raw.answer;
  });
  if(report.selection?.proof.input!==state.selection?.proof.input||report.design.proof.input!==state.design.proof.input||
     !designOnly&&report.reviews[0].proof.input!==state.reviews[0]?.proof.input)
    throw Error('评审输入未核实');
  return report;
}

export function checkReport(report,archive=library(),trace){
  // A report covers its original participants. Later releases are not assessed
  // by an older review, nor do they invalidate the recorded control group.
  const works=(report.focus?report.design.works:report.reviews).map(r=>{
    if(report.designOnly&&r.key===report.focus&&trace?.state==='failed'&&!trace.game&&
       trace.events.at(-1)?.command==='failed'&&independentRun(trace.events)){
      const first=trace.events.find(e=>e.command==='design');
      if(first)return {key:r.key,title:first.title,design:first.detail};
    }
    return archive.works.find(w=>w.key===r.key);
  });
  if(works.includes(undefined)||report.excluded?.some(k=>!archive.excluded.includes(k)))
    throw Error('作品的来源已变化');
  const events=trace?.events||works.find(w=>w.key===report.focus)?.events;
  const replayed=replay({works,excluded:report.excluded,focus:report.focus,designOnly:report.designOnly,events},
    id=>report.replies.find(r=>r.id===id)?.answer);
  if(JSON.stringify(replayed)!==JSON.stringify(report))throw Error('对照结果与原始评审或作品不符');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [command,dir]=process.argv.slice(2);
  const file=path.resolve(import.meta.dirname,'../platform/lab/review/report.json');
  if(command==='--verify'){
    checkReport(JSON.parse(fs.readFileSync(file,'utf8')));
    console.log('原文、配对、源码片段和评审回放一致。');
  }else if(command==='--export'&&dir){
    const report=replay(library(),(id,prompt)=>{
      const row=JSON.parse(fs.readFileSync(path.join(dir,id+'.json'),'utf8'));
      if(row.prompt!==prompt||!row.trace.some(t=>t.command==='turn/completed'))throw Error('输入或会话未核实');
      return row.answer;
    });
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
    console.log(report.reviews.length+' 款作品，'+report.design.pairs.length+' 组对照');
  }else if(command==='--collect'&&dir){
    const controller=new AbortController();
    process.once('SIGINT',()=>controller.abort());
    const {works}=library();
    try{await collect([comparison(works),...works.map(implementation)],dir,controller.signal);}
    finally{controller.abort();}
  }else throw Error('用法 node scripts/lab-review-cli.mjs --collect 私有记录目录 或 --export 私有记录目录 或 --verify');
}
