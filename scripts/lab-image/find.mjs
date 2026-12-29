// Development tool, run in /work only. Build the index from the current
// checkout including local edits. It is never imported by the game bundle.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {bundle} from './build.mjs';
import {examples} from './examples.mjs';

const root='src/act/';
const label=(row,name)=>row.file.slice(root.length)+(name?'#'+name:'');
const example=(row,name)=>examples[label(row,name)];
const location=file=>pathToFileURL(path.resolve(file)).href;

export async function directory(){
  const files=fs.readdirSync(root,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()&&/\.[cm]?js$/.test(f.name))
    .map(f=>path.join(f.parentPath,f.name)).sort();
  const all=new Map(files.map(file=>[file,{file,source:fs.readFileSync(file,'utf8'),names:[],deps:[]}]));
  const options={bundle:true,splitting:true,packages:'external',platform:'neutral',format:'esm',
    target:'es2022',write:false,metafile:true,logLevel:'silent',outdir:'.index'};
  // A half-edited file must not hide all other capabilities.
  let pending=files;
  while(pending.length){
    try{
      const {metafile}=await build({...options,entryPoints:pending});
      for(const out of Object.values(metafile.outputs)){
        const row=all.get(out.entryPoint);
        if(row)row.names=out.exports;
      }
      for(const row of all.values()){
        row.deps=(metafile.inputs[row.file]?.imports||[]).map(i=>i.path);
      }
      break;
    }catch(e){
      let removed=false;
      for(const err of e.errors||[]){
        const row=all.get(err.location?.file);
        if(!row||row.error)continue;
        row.error=err.text;removed=true;
      }
      if(!removed)throw e;
      pending=pending.filter(file=>!all.get(file).error);
      options.plugins=[{name:'skip-broken',setup(b){
        b.onLoad({filter:/\.[cm]?js$/},args=>all.get(path.relative(process.cwd(),args.path))?.error?
          {contents:'module.exports={}',loader:'js'}:undefined);
      }}];
    }
  }
  for(const row of all.values()){
    const graph=new Set(row.deps);
    for(const dep of graph)for(const next of all.get(dep)?.deps||[])graph.add(next);
    row.node=[...graph].some(f=>f.startsWith('node:'));
    row.summary=row.source.match(/^\/\/\s*(.+)/m)?.[1]?.slice(0,110)||'见源码';
  }
  return [...all.values()];
}

// Join by file AND export so renames, re-exports and edits to this checkout
// don't silently substitute a different function for the tested one.
export function guided(rows){
  const entries=[];
  for(const row of rows){
    if(row.error||row.node)continue;
    for(const name of row.names){
      const guide=example(row,name);
      if(guide)entries.push({file:row.file,name,id:label(row,name),guide});
    }
  }
  return entries;
}

// The first screen should still make sense if a caller pipes it through head.
export function listing(rows,filter=''){
  const paths=rows.filter(r=>label(r).includes(filter));
  const entries=filter?[]:guided(paths).map(({id,guide})=>id+'  '+guide.title+'  ·  '+guide.limits.split('。',1)[0]);
  const lines=[rows.length+' 个源码文件，按需过滤或用管道分页。声明另查 pages，资源另查 assets。'];
  if(entries.length){
    lines.push('以下 '+entries.length+' 个导出有独立行为用例。标识相对于 src/act/，完整文件表在下方。',
      'node /kit/find.mjs show 标识  查看导入、示例、限制和包大小。try 标识  在浏览器验证用例。',
      ...entries,'全部源码与导出（list 路径片段 可单独筛选）');
  }
  for(const r of paths)lines.push([label(r),r.node?'[Node]':'',r.error||r.names.join(' ')].join(' '));
  return lines;
}

// The optional hints and ordinary manual queries use the same vocabulary.
// No match is fine. Full source search still covers entries without a guide.
export function matchTerms(guide,parts){
  if(!guide?.terms)return [];
  return guide.terms.split('|').filter(t=>parts.some(p=>/^[a-z0-9 ]+$/.test(t)?
    (' '+p.replace(/[^a-z0-9]+/g,' ')+' ').includes(' '+t+' '):p.includes(t)));
}

export function search(rows,query){
  const words=query.toLowerCase().trim().slice(0,256).split(/[\s，。！？、,]+/).filter(Boolean);
  const tokens=[...new Set(words.flatMap(word=>[...word.matchAll(/(?=([\u3400-\u9fff]{2}))/g)].map(m=>m[1])))];
  const hits=[];
  for(const r of rows){
    const file=label(r).toLowerCase(),source=r.source.toLowerCase();
    const score=words.reduce((s,q)=>s+(file===q||file===q+'.js'?140:file.includes(q)?45:source.includes(q)?5:0),0);
    if(score)hits.push({id:label(r),title:r.summary,score});
    for(const name of r.names){
      const guide=example(r,name),title=guide?.title||'';
      const n=name.toLowerCase();
      const rank=(matchTerms(guide,[words.join(' ')]).length?75:0)+
        words.reduce((s,q)=>s+(n===q?160:n.includes(q)?80:title.includes(q)?70:0),0)
        +tokens.reduce((s,t)=>s+(title.includes(t)?6:0),0);
      if(rank)hits.push({id:label(r,name),title:title||r.summary,score:rank+(guide?5:0)});
    }
  }
  return hits.sort((a,b)=>b.score-a.score);
}

function select(rows,query){
  const [id,name]=query.replace(/^(\.\/)?src\/act\//,'').split('#');
  const direct=rows.find(r=>[id,id+'.js'].includes(label(r)));
  if(direct){
    if(name&&!direct.names.includes(name))throw Error('找不到导出 '+query);
    return [direct,name];
  }
  const matches=rows.filter(r=>r.names.includes(query));
  if(!matches.length)throw Error('没有找到 '+query+'，可自行实现或换词搜索');
  if(matches.length===1)return [matches[0],query];
  const primary=matches.filter(r=>example(r,query));
  if(primary.length===1)return [primary[0],query];
  throw Error('请用文件名#导出名区分 '+matches.map(r=>label(r,query)).join(' '));
}
export function snippet(row,name){
  const guide=example(row,name);
  const statement='import '+(name?'{ '+name+' }':'* as api')+' from '+JSON.stringify('./'+row.file)+';';
  const body=guide?guide.code:'return typeof '+(name||'api')+';';
  return [statement,guide?.imports||'',guide?'function check(ok){if(!ok)throw Error("行为与示例不符")}':'',
    'const result=await (async()=>{',body,'})();','document.body.textContent=JSON.stringify(result);'].filter(Boolean).join('\n');
}

export async function inspectEntry(row,name,run){
  if(row.error)throw Error(row.file+' '+row.error);
  const guide=example(row,name),code=snippet(row,name);
  console.log(label(row,name),guide?.title||row.summary);
  if(guide?.signature)console.log(guide.signature);
  if(guide?.saves)console.log(guide.saves);
  if(!name)console.log('导出',row.names.join(' ')||'无具名导出');
  const line=name&&row.source.split('\n').findIndex(s=>s.includes(name)&&/\bexport\b/.test(s));
  if(Number.isInteger(line)&&line>=0)console.log(row.file+':'+(line+1),row.source.split('\n')[line].slice(0,300));
  console.log('直接依赖',row.deps.join(' ')||'无');
  if(/\bfetch\s*\(/.test(row.source))console.log('此文件含资源请求。隔离环境不允许联网，请将所需本地文件 import 到包内，查询 assets。');
  if(/\b(document|window)\b/.test(row.source))console.log('此文件涉及浏览器环境。使用前核对实际 DOM、监听器和清理要求。');
  console.log(guide?.limits||'未提供行为用例。试载只检查打包、初始化及导出类型。状态、资源、宿主和释放要求请核对源文件。');
  if(row.node){
    console.log('仅 Node 工具，可能需要完整仓库。请勿导入浏览器作品。');
    if(run)throw Error('不适用于浏览器试载');
    return;
  }
  console.log(code);
  const {pack,modules}=await bundle(code);
  const bytes=Buffer.byteLength(pack.js,'base64')+Buffer.byteLength(pack.css,'base64');
  console.log('本例浏览器打包',bytes,'字节，包含',modules.length,'个文件。尚未验证你的场景。');
  if(run){
    const {inspect}=await import('./check.mjs');
    const {playDocument}=await import('./player.mjs');
    const {state}=await inspect(playDocument(pack),{expectResult:true});
    console.log(guide?'行为用例通过':'仅试载通过',state.text);
  }
}

async function dataBook(){
  const api=await import(location(root+'capabilities.js'));
  return {book:api.capabilityBook(),find:api.findPages};
}

async function main([action,...args]){
  const query=args.join(' ').trim();
  if(action==='assets'){
    for(const name of fs.readdirSync(root,{recursive:true}).sort()){
      if(!/\.(json|glb|gltf|bin|css|svg|png|jpg|webp|woff2)$/.test(name)||!name.includes(query))continue;
      const stat=fs.lstatSync(root+name);
      if(stat.isFile())console.log(root+name,stat.size,'B');
    }
    return;
  }
  if(action==='pages'||(action==='show'&&query.startsWith('page:'))){
    const {book}=await dataBook();
    if(action==='pages')for(const p of book.values())console.log('page:'+p.id,p.name);
    else{
      const page=book.get(query.slice(5));
      if(!page)throw Error('找不到该声明');
      console.log(page.name+'\n'+page.body);
    }
    return;
  }
  if(!['list','search','show','try'].includes(action)||(!query&&action!=='list')){
    console.log('node /kit/find.mjs list [路径片段] | search "需求" | show 文件.js#导出名或函数名 | try 同一标识 | pages | show page:编号 | assets [路径片段]');
    return;
  }
  const rows=await directory();
  if(action==='list'){
    console.log(listing(rows,query).join('\n'));
  }else if(action==='search'){
    const hits=search(rows,query).slice(0,12);
    if(!hits.length)console.log('没有匹配的代码，可跳过或自行编写。');
    for(const h of hits)console.log(h.id,h.title);
    try{
      const {book,find}=await dataBook();
      const ids=new Set(find(book,args).flatMap(h=>h.hits));
      for(const id of [...ids].slice(0,5))console.log('page:'+id,'[声明]',book.get(id).name);
    }catch(e){console.log('声明读取失败',e.message);}
  }else await inspectEntry(...select(rows,query),action==='try');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
}
