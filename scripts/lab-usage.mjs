// Observe the delivered bundle at startup and while replaying ordinary inputs.
// No generated code runs on the host. This does not patch or re-save the work.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {labJobs} from './lab-task.mjs';
import {openBox} from './lab-box.mjs';

export const fingerprint=pack=>createHash('sha256').update(JSON.stringify(pack)).digest('hex');
export function inputs(steps){
  assert.ok(Array.isArray(steps)&&steps.length>0&&steps.length<=80,'需要一段操作');
  for(const step of steps){
    const [op,value]=step;
    assert.ok(Array.isArray(step)&&step.length===2);
    if(op==='wait')assert.ok(Number.isInteger(value)&&value>0&&value<=8000);
    else if(op==='move'||op==='click')assert.ok(Array.isArray(value)&&value.length===2&&value.every(Number.isFinite));
    else assert.ok(['press','down','up','button'].includes(op)&&typeof value==='string'&&value.length>0&&value.length<=90);
  }
  return steps;
}

export async function usage(game,steps){
  inputs(steps);
  assert.match(game.base,/^[a-f0-9]{40}$/);
  const {signal}=new AbortController();
  const box=await openBox({base:game.base,source:{game},signal,emit(){},commandTimeoutMs:90000});
  try{
    const probe=fs.readFileSync(new URL('./probes/usage.mjs',import.meta.url),'utf8');
    const program='const steps='+JSON.stringify(steps)+';\n'+probe;
    const result=await box.execute("node --input-type=module <<'PROBE'\n"+program+"\nPROBE",'研发操作对照');
    assert.equal(result.code,0,result.text.slice(-1200));
    const data=JSON.parse(result.text.trim());
    assert.equal(data.hash,fingerprint(game.pack),'重建包与交付不符');
    const base=new Set(game.evidence.base.map(m=>m.file));
    for(const k of ['start','play']){
      assert.ok(Array.isArray(data[k]),'本次没有采集到调用，不能判断是否复用');
      data[k]=data[k].filter(c=>base.has(c.file));
    }
    return {...data,steps};
  }finally{await box.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [key,raw]=process.argv.slice(2);
  assert.match(key||'',/^[a-z0-9-]{1,48}$/,'用法 node scripts/lab-usage.mjs 作品编号 操作数组');
  const game=labJobs().get(key,0,true)??JSON.parse(fs.readFileSync(new URL('../platform/lab/works/'+key+'.json',import.meta.url),'utf8')).game;
  console.log(JSON.stringify(await usage(game,JSON.parse(raw)),null,2));
}
