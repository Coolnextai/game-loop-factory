// Compare an archived batch only. This entry point never starts a build,
// opens an author workspace or sends an assessment to the author.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {comparison,digest,library,requestText,selection,verifyReview,worksDir} from './lab-review.mjs';
import {collect,publicReview} from './lab-review-cli.mjs';
import {message} from '../platform/lab/review/selection/record.js';

export function archivedBatch(key,dir=worksDir){
  const {works}=library(dir),source=works.find(w=>w.key===key);
  if(!source)throw Error('找不到独立首稿');
  const {events}=source,first=events.findIndex(e=>e.command==='message');
  if(first<0||first>=events.findIndex(e=>e.command==='design'))throw Error('没有开发前的原始候选');
  const {choices}=JSON.parse(events[first].detail);
  if(!Array.isArray(choices)||!choices.some(c=>c.design===source.design&&c.title===source.title))
    throw Error('原始候选与存档不符');
  // Freeze the historical pool. Never compare a candidate to its own later
  // release. Only the participants are recovered, not any former judgments.
  const {review}=JSON.parse(fs.readFileSync(path.join(dir,key+'.json'),'utf8'));
  const group=review.design.works.map(r=>works.find(w=>w.key===r.key));
  if(review.focus!==key||group.includes(undefined)||!group.includes(source)||new Set(group).size!==group.length||
    digest(requestText(comparison(group,key)))!==review.design.proof.input)
    throw Error('原先的参照稿无法核实');
  return {choices,peers:group.filter(w=>w!==source)};
}

export function trials({choices,peers},wishes){
  if(!wishes.length||new Set(wishes).size!==wishes.length)throw Error('需要不重复的选稿要求');
  return [false,true].flatMap(reverse=>wishes.map(wish=>selection(choices,peers,wish,{reverse})));
}

export function selectionReport(batch,wishes,lookup){
  const tasks=trials(batch,wishes),base=tasks[0];
  const sources=(docs,input)=>docs.map(({title},i)=>({title,text:Object.values(input)[i]}));
  const report={version:1,instruction:base.instruction,candidates:sources(base.docs,base.data.candidates),
    history:sources(base.refs,base.data.history),groups:wishes.map(wish=>({wish,rounds:[]}))};
  for(const task of tasks){
    const prompt=requestText(task),answer=lookup(digest(prompt),prompt);
    const {proof}=verifyReview(task,answer);
    const order=task.docs.map(c=>base.docs.findIndex(row=>row.design===c.design));
    const round={order,proof,answer},group=report.groups.find(g=>g.wish===task.data.wish);
    if(message(report,group,round)!==prompt)throw Error('选稿输入无法还原');
    group.rounds.push(round);
  }
  return publicReview(report);
}

export function checkSelection(report,batch){
  const answers=new Map(report.groups.flatMap(g=>g.rounds.map(r=>[r.proof.input,r.answer])));
  const rebuilt=selectionReport(batch,report.groups.map(g=>g.wish),id=>answers.get(id));
  if(JSON.stringify(report)!==JSON.stringify(rebuilt))throw Error('选稿记录与原文、顺序或回复不符');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [mode,key,dir,...wishes]=process.argv.slice(2);
  const file=path.resolve(import.meta.dirname,'../platform/lab/review/selection/report.json');
  if(mode==='--verify'&&key){
    checkSelection(JSON.parse(fs.readFileSync(file,'utf8')),archivedBatch(key));
    console.log('候选、参照、实发文字、换序与原始回复一致。');
  }else if(mode==='--collect'&&dir){
    const controller=new AbortController();
    process.once('SIGINT',()=>controller.abort());
    try{await collect(trials(archivedBatch(key),wishes),dir,controller.signal);}
    finally{controller.abort();}
  }else if(mode==='--export'&&dir){
    const threads=new Set();
    const report=selectionReport(archivedBatch(key),wishes,(id,prompt)=>{
      const row=JSON.parse(fs.readFileSync(path.join(dir,id+'.json'),'utf8'));
      const thread=row.trace.find(t=>t.command==='thread/started')?.threadId;
      if(row.prompt!==prompt||!thread||threads.has(thread)||!row.trace.some(t=>t.command==='turn/completed'))
        throw Error('独立会话或实发内容未核实');
      threads.add(thread);
      return row.answer;
    });
    fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
    console.log(report.candidates.length+' 份候选，'+report.groups.length+' 个要求，'+threads.size+' 次独立选稿');
  }else throw Error('用法 node scripts/lab-selection.mjs --verify 作品编号 或 --collect/--export 作品编号 私有目录 要求…');
}
