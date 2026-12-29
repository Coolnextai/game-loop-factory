// Opt-in controls for published versions only. No part of an author's prompt,
// game, build or save. Usage: node scripts/revision-controls.mjs [work keys...]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {openBox} from './lab-box.mjs';
import {riding} from './probes/edits/direction.mjs';

const read=k=>JSON.parse(fs.readFileSync(new URL('../platform/lab/works/'+k+'.json',import.meta.url)));
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const original='sea-stitch';
const group=read('index').filter(e=>e.variantOf===original&&e.series==='edits');
const requested=process.argv.slice(2);
for(const k of requested)assert.ok(group.some(e=>e.key===k),'未知副本 '+k);
let legacy;
const saved=new Map();
async function observe(key){
  const {game}=read(key);
  const base=spawnSync('git',['cat-file','-e',game.base]).status===0?game.base:'HEAD';
  const box=await openBox({base,source:{game},signal:new AbortController().signal,emit(){},commandTimeoutMs:200000});
  async function probe(name,extra={}){
    const src=fs.readFileSync(new URL('./probes/'+name+'.mjs',import.meta.url),'utf8');
    const seed='Object.assign(globalThis,'+JSON.stringify({legacySave:legacy,...extra})+');\n';
    const command="node --input-type=module <<'PROBE'\n"+seed+src+"\nPROBE";
    const result=await box.execute(command,'研发对照');
    assert.equal(result.code,0,key+' '+name+': '+result.text.slice(-1024));
    const data=JSON.parse(result.text.trim().split('\n')[0]);
    if(name!=='edits/seed')assert.equal(data.original,digest(game.pack),key+' 还原包与交付包不符');
    return data;
  }
  try{
    if(key===original){
      legacy=await probe('edits/seed');
      assert.equal(legacy.records.filter(Boolean).length,6);
    }
    const keep=await probe('follow'),track=await probe('edits/track');
    const rail=await probe('edits/rail'),reach=await probe('edits/reach');
    assert.equal(keep.fixture,digest(legacy));assert.equal(rail.fixture,keep.fixture);
    saved.set(key,rail);
    const parent=group.find(e=>e.key===key)?.parent;
    let previous;
    if(parent&&parent!==original&&saved.has(parent)){
      const first=saved.get(parent);
      const {cases:[loaded]}=await probe('edits/rail',{previousStore:first.store});
      const lift=first.cases.find(c=>c.run==='lift');
      previous={kept:loaded.kept,line:loaded.record===lift.record,options:loaded.options,
        riding:digest(loaded.rail)===digest(lift.rail),errors:loaded.problems};
    }
    const ui=await probe('edits/options');
    const levels=ui.cases.filter(c=>c.options).map(c=>c.options);
    const rules=await probe('edits/levels',{levels});
    const pause=levels.length>2?await probe('edits/pause'):null;
    return {keep,track,rail,reach,ui,rules,pause,previous};
  }finally{await box.close();}
}
const base=await observe(original);
function describe(key,{keep,track,rail,reach,ui,rules,pause,previous}){
  const normal=s=>!['action','cancel'].includes(s);
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const changes=keep.trail.filter((r,i)=>!equal(r,base.keep.trail[i])&&normal(r[0]));
  const pics=Object.keys(keep.pictures).filter(n=>keep.pictures[n]!==base.keep.pictures[n]);
  const [a,b]=rail.cases;
  assert.equal(keep.trail.length,128);
  const offsets=a.rail.map(([x,z],i)=>Math.hypot(x-b.rail[i][0],z-b.rail[i][1]));
  const long=reach.checks.filter(c=>c.radius>33);
  console.log(JSON.stringify({key,hash:track.original,legacy:keep.fixture,previous,
    lines:track.default.map(r=>({input:r.run,length:r.length,time:r.seconds,line:r.line?digest(r.line):r.message})),
    movementSamples:keep.trail.filter(r=>normal(r[0])).length,movementDifferences:changes.length,pictureDifferences:pics,
    reloaded:rail.cases.map((c,i)=>({input:c.run,old:c.valid,best:c.keep,reload:c.reload,record:c.record,
      riding:c.rail.filter(r=>r[3]===0).length,errors:c.problems,
      direction:track.default[i].line&&digest(track.default[i].line)===c.record?riding(track.default[i].line,c.rail):null})),
    options:ui.cases,levels:rules.cases.map(c=>({level:c.options.assist,yaw:c.turn.map(t=>t.p[2]),
      current:c.flow.offset,lines:c.traces.map(t=>t.line)})),pause:pause?.cases,
    maxSeparation:Math.max(...offsets),long:{created:long.length,rideable:long.filter(c=>c.board===1).length}}));
}
describe(original,base);
for(const key of requested.length?requested:group.map(e=>e.key))describe(key,await observe(key));
