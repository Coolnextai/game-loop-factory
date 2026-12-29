// Explicit snapshot of one reviewed local run for the static site. The server
// never publishes a run on its own, never copies a local account or thread id,
// and never loads a generated module into the build process.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {labJobs} from './lab-task.mjs';
import {runReport} from './lab-review-cli.mjs';
import {usage} from './lab-usage.mjs';

export function portableLab(trace,game){
  if(trace?.state!=='completed'||!game?.pack?.js||!game?.files?.['game.js']||!Array.isArray(game.delta))throw Error('请选择已完成的开发记录');
  for(const [name,file] of Object.entries(game.files)){
    const digest=createHash('sha256').update(Buffer.from(file.body,file.binary?'base64':'utf8')).digest('hex');
    if(digest!==file.hash||!game.delta.some(d=>d.file===name&&d.hash===digest))throw Error('源码与最终差异不一致');
  }
  return publicTrace(trace,game);
}
// Publishing a draft requires a separate explicit command. Neither opening a
// job nor publishing its final trace publishes the private development build.
export function portableDraft(trace,draft){
  const event=trace?.events.find(e=>e.command==='draft');
  if(!event||!draft?.pack?.js||event.number!==draft.number||event.detail!==draft.how||
     !trace.events.some(e=>e.command==='exit'&&e.number===event.number&&e.code===0))
    throw Error('没有找到对应的已验证草稿');
  const {title,number,how,pack,parent}=draft;
  return checked({title,number,how,pack,parent,ms:event.ms});
}
function publicTrace(trace,game){
  const events=trace.events.map(({ms,command,detail,number,by,code,title,changed})=>({ms,command,detail,number,by,code,title,changed}));
  const data={state:trace.state,events,game};
  return checked(data);
}
function checked(data){
  if(/sk-[a-z0-9_-]{16,}|(?:github_pat_|ghp_)[a-z0-9_]{12,}|Bearer [a-z0-9]{12,}|BEGIN [A-Z ]*PRIVATE KEY|[\\/]Users[\\/]/i.test(JSON.stringify(data)))
    throw Error('记录中可能有私有信息，未导出');
  return data;
}
// Publish a playable work first. A later review may only annotate the identical
// public record. The existing index order and any other metadata stay intact.
export function attachReview(key,released,reviewed,index){
  const {review,activity,...source}=reviewed;
  const rows=index.filter(item=>item.key===key);
  if(!review||review.focus!==key||review.designOnly||rows.length!==1||rows[0].review||
     source.state!=='completed'||JSON.stringify(released)!==JSON.stringify(source))
    throw Error('原作品、发布清单或评审记录不符，未更新');
  return index.map(item=>item.key===key?{...item,review:true}:item);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [id,key,mode,actions]=process.argv.slice(2);
  if(!/^[a-z0-9-]{1,48}$/.test(key||''))throw Error('用法 node scripts/package-lab.mjs 本机记录编号 作品编号');
  if(mode!==undefined&&!['--review','--design-only','--draft'].includes(mode)||actions&&mode!=='--review')
    throw Error('可选 --draft、--design-only 或 --review [操作数组]');
  const jobs=labJobs(),trace=jobs.get(id),game=jobs.get(id,0,true);
  const draftFile=path.resolve(import.meta.dirname,'../platform/lab/drafts',key+'.json');
  if(mode==='--draft'){
    const draft=portableDraft(trace,jobs.draft(id));
    fs.mkdirSync(path.dirname(draftFile),{recursive:true});
    fs.writeFileSync(draftFile,JSON.stringify(draft)+'\n',{flag:'wx'});
    console.log(draft.title,'lab/?draft='+key,draft.ms+'ms');
    process.exit(0);
  }
  const stopped=mode==='--design-only'&&trace?.state==='failed'&&!game;
  if(mode==='--design-only'&&!stopped)throw Error('只可用未交付的独立构思');
  const data=stopped?publicTrace(trace):portableLab(trace,game);
  if(!stopped&&fs.existsSync(draftFile)){
    const preview=portableDraft(trace,jobs.draft(id));
    if(JSON.stringify(preview)!==fs.readFileSync(draftFile,'utf8').trim())throw Error('已有草稿与开发记录不符');
    data.preview=key;
  }
  if(stopped||mode==='--review')data.review=runReport(key,data,jobs.review(id));
  if(actions){
    const {hash,start,play,steps}=await usage(game,JSON.parse(actions));
    data.activity=checked({hash,start,play,steps});
  }
  const dir=path.resolve(import.meta.dirname,'../platform/lab/works');
  fs.mkdirSync(dir,{recursive:true});
  const file=path.join(dir,key+'.json'),index=path.join(dir,'index.json');
  const older=fs.existsSync(index)?JSON.parse(fs.readFileSync(index,'utf8')):[];
  const append=mode==='--review'&&fs.existsSync(file);
  const annotated=append?attachReview(key,JSON.parse(fs.readFileSync(file,'utf8')),data,older):null;
  fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n',{flag:append?'w':'wx'});
  if(!stopped){
    const item={key,title:data.game.title,...(data.review?{review:true}:{})};
    fs.writeFileSync(index,JSON.stringify(annotated||[item,...older],null,2)+'\n');
    console.log(data.game.title,'lab/?work='+key+'&play=1');
  }
  console.log('lab/?work='+key,data.review?'lab/review/?report='+key:'');
}
