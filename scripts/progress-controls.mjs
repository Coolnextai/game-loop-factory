// Compare the unchanged work and selected published copies in separate
// offline workboxes. No author instructions or generated code run here.
import fs from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {openBox} from './lab-box.mjs';
import {fingerprint} from './lab-usage.mjs';
import {revisionAt} from './lab-effort.mjs';

export async function progressCheck(game,{snapshot=false}={}){
  const {signal}=new AbortController();
  const box=await openBox({base:game.base,source:{game},signal,emit(){},commandTimeoutMs:100000});
  try{
    const probe=fs.readFileSync(new URL('./probes/progress.mjs',import.meta.url),'utf8');
    const result=await box.execute("node --input-type=module <<'PROBE'\n"+probe+"\nPROBE",'研发对照');
    assert.equal(result.code,0,result.text.slice(-1150));
    const data=JSON.parse(result.text.trim());
    if(!snapshot)assert.equal(data.hash,fingerprint(game.pack),'重建结果与交付不符');
    else assert.ok(!game.pack,'中间版本不能冒充交付包');
    assert.deepEqual(data.problems,[]);
    assert.ok(data.rejected>0,'没有重现写入失败');
    return data;
  }finally{await box.close();}
}

export async function testBridge(base='HEAD'){
  const box=await openBox({base,signal:new AbortController().signal,emit(){}});
  try{
    const probe=fs.readFileSync(new URL('./probes/store-ack.mjs',import.meta.url),'utf8');
    const result=await box.execute("node --input-type=module <<'PROBE'\n"+probe+"\nPROBE",'研发对照');
    assert.equal(result.code,0,result.text.slice(-1000));
    return JSON.parse(result.text);
  }finally{await box.close();}
}

// The fixture is for this archived UI only. It never participates in the
// matching, development request or choice of a library.
export function passesProgress(data){
  const expected={...data.old,coins:480,fin:1,sail:1};
  const {intact,canRetry,protectedData,actionable}=data;
  return intact&&canRetry&&protectedData&&actionable&&data.rejected>0&&
    data.problems.length===0&&data.before.includes('750')&&data.failed.includes('610')&&
    data.afterSecond.includes('480')&&data.reopened.includes('480')&&
    data.corrupt.includes('无法读取')&&data.fresh?.sound===false&&
    ['正在保存','保存失败','重试','已保存'].every(l=>data.labels.includes(l))&&
    data.levels.join()==='1,1,0'&&isDeepStrictEqual(data.persisted,expected);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=key=>JSON.parse(fs.readFileSync(new URL('../platform/lab/works/'+key+'.json',import.meta.url)));
  const original='whale-express',copies=read('index').filter(w=>w.variantOf===original&&w.measure);
  const keys=process.argv.slice(2).filter(a=>a!=='--history');
  const history=process.argv.includes('--history');
  const source=read(original).game;
  if(!keys.length||keys.includes('--bridge')){
    const bridge=await testBridge(copies.length?read(copies[0].key).game.base:'HEAD');
    console.log(JSON.stringify({bridge}));
  }
  for(const key of keys.length?keys:[original,...copies.map(w=>w.key)]){
    if(key==='--bridge')continue;
    const row=copies.find(w=>w.key===key);
    assert.ok(key===original||row,'未知副本');
    const {game,events}=read(key);
    if(history&&row){
      for(const {number:num} of events.filter(e=>e.command==='diff'&&e.number<=row.checkedAt)){
        const copy=revisionAt(source,events,num,game.base);
        const data=await progressCheck(copy,{snapshot:true});
        console.log(JSON.stringify({key,num,...data}));
        assert.equal(passesProgress(data),num===row.checkedAt,'最早通过版本不符');
      }
    }
    const result=await progressCheck(game);
    console.log(JSON.stringify({key,...result}));
    assert.equal(passesProgress(result),key!==original,'交付版本与记录不符');
  }
}
