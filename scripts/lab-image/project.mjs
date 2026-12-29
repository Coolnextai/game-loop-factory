// Bootstrap only, before the first author command. Native package imports point
// at the edited checkout, never at a barrel that loads unrelated modules.
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {directory,guided,matchTerms} from './find.mjs';

// Only match descriptions declared alongside working examples. Never copy
// an author's free text into the manifest or infer a genre from the project.
export function suggestions(entries,imports,needs){
  if(!needs)return [];
  const parts=[needs.wish,needs.design].filter(Boolean).flatMap(text=>text.normalize('NFKC').toLowerCase()
    .split(/[。,;!?\n]/u).map(s=>s.trim()).filter(s=>s&&
      !/^(?:请)?(?:保留|沿用|保持|不改|不要改|别改|不要动|不调整|无需|不需要|keep |preserve |unchanged )|(?:不变|保持原样|不用改)$/.test(s)));
  const matches=[];
  for(const {name,guide,id} of entries){
    if(!imports['#act/'+name]||!guide.terms||!guide.saves)continue;
    const hits=matchTerms(guide,parts);
    const exact=parts.some(s=>s.split(/[^a-z0-9]+/).includes(name.toLowerCase()));
    if(exact)hits.unshift(name);
    if(!hits.length)continue;
    const score=(exact?10:0)+hits.length;
    const line='可选 · '+hits.slice(0,3).join(' / ')+' → import { '+name+" } from '#act/"+name+"' · "+
      guide.signature+' · '+guide.saves+' '+guide.limits+' · 验证 node /kit/find.mjs try '+id;
    matches.push({score,line});
  }
  return matches.sort((a,b)=>b.score-a.score).slice(0,3).map(m=>m.line);
}

export function project(rows,needs){
  const paths=new Map(),entries=guided(rows);
  for(const {name,file} of entries){
    // A future second guide with the same export must not take over the name.
    const key='#act/'+name;
    paths.set(key,paths.has(key)?null:'./'+file);
  }
  const imports=Object.fromEntries([...paths].filter(([,file])=>file));
  imports['#act/*.js']='./src/act/*.js';
  // Only a compact call shape, generated from the same guides as show/try.
  // The developer sees it when reading the manifest, never in the brief.
  const api=Object.fromEntries(entries.filter(({name,guide})=>imports['#act/'+name]&&guide.signature)
    .map(({name,guide})=>[name,guide.signature+' · '+guide.title]));
  const optional=suggestions(entries,imports,needs);
  return {
    type:'module',private:true,
    ...(optional.length?{optional}:{}),
    description:"可选本地模块。按名称导入的写法为 import { X } from '#act/X'。可用 node /kit/find.mjs show X 查接口、用例和限制。",
    playtest:"可选浏览器测试，操作、读档和刷新。import {playtest} from '/kit/playtest.mjs'。用例见 node /kit/playtest.mjs --help。",
    // A short preview should show how to call a module before listing paths.
    api,imports,
    scripts:{act:'node /kit/find.mjs'},
  };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  // A problem in an optional index must not block a standalone game.
  const rows=await directory().catch(e=>{console.error('短名称索引不可用',e.message);return [];});
  const needs=process.argv.includes('--needs')?JSON.parse(readFileSync(0,'utf8')):undefined;
  const manifest=JSON.stringify(project(rows,needs),null,2)+'\n';
  writeFileSync('package.json',manifest,{flag:'wx'});
  process.stdout.write(manifest);
}
