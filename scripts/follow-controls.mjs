// Compare published copies only. This is an opt-in regression check, never a
// prompt, template or release gate. Run all copies or pass one or more work keys.
//   node scripts/follow-controls.mjs follow-c
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {openBox} from './lab-box.mjs';

const original='sea-stitch';
const read=key=>JSON.parse(fs.readFileSync(new URL('../platform/lab/works/'+key+'.json',import.meta.url)));
const copies=read('index').filter(x=>x.variantOf===original&&!x.series).map(x=>x.key);
const requested=process.argv.slice(2);
for(const key of requested)assert.ok(copies.includes(key),'未知副本 '+key);
const probe=fs.readFileSync(new URL('./probes/follow.mjs',import.meta.url),'utf8');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
// A shallow checkout may lack the historical tree. Always compare a clean
// build to the published bundle before using an instrumented build.
const frozen='5ae43a6d291162bfe6359e5c4ab3783ea01ed929';
const base=spawnSync('git',['cat-file','-e',frozen]).status===0?frozen:'HEAD';

async function observe(key) {
  const {game}=read(key);
  const box=await openBox({base,source:{game},signal:new AbortController().signal,emit(){},commandTimeoutMs:100000});
  try{
    const reply=await box.execute("node --input-type=module <<'PROBE'\n"+probe+"\nPROBE",'研发对照');
    assert.equal(reply.code,0,reply.text.slice(-1200));
    const info=JSON.parse(reply.text.trim().split('\n')[0]);
    assert.equal(info.original,digest(game.pack),key+' 还原包与交付包不符');
    assert.equal(info.trail.length,128);
    assert.equal(Object.keys(info.pictures).length,13);
    return info;
  }finally{await box.close();}
}

const baseline=await observe(original);
for(const key of requested.length?requested:copies){
  const {fixture,trail,pictures,init,active,later}=await observe(key);
  assert.equal(fixture,baseline.fixture,key+' 起始存档不同');
  for(const [i,row] of trail.entries())assert.deepEqual(row,baseline.trail[i],key+' 第 '+(i+1)+' 帧不同');
  assert.deepEqual(pictures,baseline.pictures,key+' 主画面不同');
  // Print direct evidence. A copy may legitimately use no built-in camera.
  const names=list=>list.map(c=>c.file+':'+c.line+' '+c.name);
  console.log(key,trail.length+' 帧相同，'+Object.keys(pictures).length+' 幅主画面校验相同',
    {start:names(init),play:names(active),fromSave:names(later)});
}
