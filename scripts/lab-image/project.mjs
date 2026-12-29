// Bootstrap only, before the first author command. Native package imports point
// at the edited checkout, never at a barrel that loads unrelated modules.
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {directory,guided} from './find.mjs';

export function project(rows){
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
  return {
    type:'module',private:true,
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
  const manifest=JSON.stringify(project(rows),null,2)+'\n';
  writeFileSync('package.json',manifest,{flag:'wx'});
  process.stdout.write(manifest);
}
