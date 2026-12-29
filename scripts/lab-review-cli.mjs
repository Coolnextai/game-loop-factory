// Explicit, local research run. No model is invoked by the site build or replay.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {library,comparison,implementation,requestText,readOnly,digest,verifyReview} from './lab-review.mjs';

export async function collect(tasks,dir,signal){
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const queue=[...tasks];
  async function runner(){
    while(queue.length&&!signal.aborted){
      const task=queue.shift(),prompt=requestText(task),hash=digest(prompt);
      const name=task.kind==='comparison'?'comparison':task.docs[0].key;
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

export function replay({works,excluded},lookup){
  const replies=[],instructions={};
  function verify(task){
    const prompt=requestText(task),id=digest(prompt);
    const answer=lookup(id,prompt);
    const result=verifyReview(task,answer);
    instructions[task.kind]=task.instruction;
    replies.push({id,answer});
    return result;
  }
  const design=verify(comparison(works));
  const reviews=works.map(w=>verify(implementation(w)));
  const report={version:1,excluded,design,reviews,instructions,replies};
  if(/sk-[a-z0-9_-]{16,}|(?:github_pat_|ghp_)[a-z0-9_]{12,}|Bearer [a-z0-9]{12,}|BEGIN [A-Z ]*PRIVATE KEY|[\\/]Users[\\/]|"threadId":/i.test(JSON.stringify(report)))
    throw Error('评审有私有信息，未导出');
  return report;
}

export function checkReport(report,archive=library()){
  // A report covers its original participants. Later releases are not assessed
  // by an older review, nor do they invalidate the recorded control group.
  const works=report.reviews.map(r=>archive.works.find(w=>w.key===r.key));
  if(works.includes(undefined)||report.excluded.some(k=>!archive.excluded.includes(k)))
    throw Error('作品的来源已变化');
  const original=replay({works,excluded:report.excluded},id=>report.replies.find(r=>r.id===id)?.answer);
  if(JSON.stringify(original)!==JSON.stringify(report))throw Error('对照结果与原始评审或作品不符');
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
