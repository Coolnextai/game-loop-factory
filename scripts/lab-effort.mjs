// Work measured from public author commands and final delivered files.
// The same count of shell calls, changed lines or seconds can represent very
// different work. Keep each measurement separate, never use a composite score.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {digest,worksDir} from './lab-review.mjs';
import {authorOutput,projectMatches} from '../platform/lab/trace.js';

// Count both native edits and shell-driven work from the same starting point.
// A round always compares with its immediate parent, even when the original
// has several independent branches. The author's optional design time counts.
export function roundEffort({state,game,events},parent){
  assert.equal(state,'completed');
  assert.equal(game.parent.digest,digest(JSON.stringify(parent.delta.map(d=>[d.file,d.op,d.hash]))));
  const live=new Set([parent,game].flatMap(g=>[...g.evidence.base,...g.evidence.own].map(m=>m.file)));
  const writes=events.filter(e=>e.command==='diff'&&e.changed.some(c=>live.has(c.file)));
  const first=writes[0],last=writes.at(-1),ready=events.findLast(e=>e.command==='ready');
  const delivered=events.findLast(e=>e.command==='turn/completed');
  assert.ok(first&&last&&ready&&delivered&&ready.ms>=delivered.ms&&delivered.ms>=last.ms);
  const commands=events.filter(e=>e.command==='exec'&&e.by==='Codex');
  const nonzero=events.filter(e=>e.command==='exit'&&e.by==='Codex'&&e.code!==0).map(e=>e.number);
  const files=game.revision.filter(c=>live.has(c.file));
  const lines=files.flatMap(c=>c.patch.split('\n')).filter(l=>/^[+-].*\S/.test(l));
  return {
    brief:game.brief,firstMs:first.ms,firstChange:first.number,lastMs:last.ms,lastChange:last.number,
    deliveredMs:delivered.ms,readyMs:ready.ms,commands:commands.length,nonzero,
    patches:events.filter(e=>e.command==='fileChange'&&e.by==='Codex').length,
    files:files.length,added:lines.filter(l=>l.startsWith('+')).length,deleted:lines.filter(l=>l.startsWith('-')).length
  };
}

export function effort({game,events,state,activity},original,checkedAt){
  assert.equal(state,'completed');
  assert.equal(game.parent.digest,digest(JSON.stringify(original.delta.map(d=>[d.file,d.op,d.hash]))));
  const project=projectMatches(events),manifest=JSON.parse(events.find(e=>e.command==='project').detail);
  const {optional,...catalog}=manifest;
  const live=new Set([...game.evidence.base,...game.evidence.own,...original.evidence.base,...original.evidence.own].map(m=>m.file));
  const implementation=events.slice(events.findIndex(r=>r.command==='design')+1);
  const received=implementation.find(e=>e.command==='turn/started');
  const ready=events.find(e=>e.command==='ready');
  const commands=events.filter(e=>e.command==='exec'&&e.by==='Codex');
  const reads=[];
  for(const {number,detail} of commands){
    const output=events.find(e=>e.command==='exit'&&e.number===number&&e.by==='Codex');
    if(!output)continue;
    const text=authorOutput(output.detail);
    for(const [path,file] of Object.entries(manifest.imports)){
      const name=path.slice(5);
      if(!path.startsWith('#act/')||path.includes('*')||!detail.includes(file.slice(2)))continue;
      if(text.includes('function '+name+'(')||text.includes('const '+name+' '))reads.push({name,number});
    }
  }
  const edits=events.filter(e=>e.command==='diff'&&e.changed.some(c=>live.has(c.file)));
  const files=game.revision.filter(c=>live.has(c.file));
  // Verify the recorded patches against both releases. Re-running diff here
  // could select a different set of matching lines on another build host.
  // A snapshot only ships source differing from its checkout. If an author
  // edited a previously untouched library, its old body isn't in the parent.
  // Verify the new bytes and event below, without faking old source.
  const missing=files.filter(c=>c.file.startsWith('src/act/')&&c.op!=='新增'&&!Object.hasOwn(original.files,c.file));
  const changed=files.filter(c=>!missing.includes(c));
  const diff=revisionAt(original,[{command:'diff',number:1,changed}],1,game.base);
  for(const file of live)if(!missing.some(c=>c.file===file))assert.equal(diff.files[file]?.hash,game.files[file]?.hash,file);
  assert.ok(edits.length&&ready.ms>=edits.at(-1).ms&&edits[0].ms>=received.ms);
  for(const file of files){
    const last=edits.flatMap(e=>e.changed).findLast(c=>c.file===file.file);
    assert.ok(last,'缺少对应写入记录');
    assert.equal(last?.hash,file.hash,file.file+' 与最终修改不符');
    assert.equal(game.files[file.file]?.hash,file.hash);
    if(file.hash)assert.equal(digest(Buffer.from(game.files[file.file].body,game.files[file.file].binary?'base64':'utf8')),file.hash);
  }
  const perFile=game.revision.map(({file,patch})=>{
    const lines=patch.split('\n').filter(l=>/^[+-].*\S/.test(l));
    const count=prefix=>lines.filter(l=>l.startsWith(prefix)).length;
    return {file,included:live.has(file),added:count('+'),deleted:count('-')};
  });
  const total=key=>perFile.reduce((n,r)=>n+(r.included?r[key]:0),0);
  const first=edits[0],last=edits.at(-1);
  const checked=edits.find(e=>e.number===checkedAt);
  if(checkedAt!=null)assert.ok(checked,'实测版本缺少对应的成品改动');
  return {
    brief:game.brief,
    input:digest(JSON.stringify([game.base,game.parent.digest,game.brief,game.design,
      implementation.find(e=>e.command==='prompt').detail,catalog])),
    offers:optional?.length||0,returned:project?.offers?.flatMap(r=>r.returned)||[],reads,
    commands:commands.length,firstChange:first.number,lastChange:last.number,changes:files.map(c=>c.file),
    ...(checked?{checkedMs:checked.ms-received.ms,checkedAt,after:commands.filter(e=>e.number>checkedAt).length}:{}),
    perFile,added:total('added'),deleted:total('deleted'),
    firstMs:first.ms-received.ms,lastMs:last.ms-received.ms,readyMs:ready.ms-received.ms,
    base:game.evidence.base, startup:game.evidence.calls,play:activity?.play,
    introduced:game.evidence.base.filter(m=>!original.evidence.base.some(o=>o.file===m.file)),
    missingOriginal:missing.map(c=>c.file)
  };
}

export function measureCopies(list){
  const read=key=>{
    assert.match(key,/^[a-z0-9-]{1,48}$/);
    return JSON.parse(fs.readFileSync(path.join(worksDir,key+'.json'),'utf8'));
  };
  const rows=list.filter(item=>item.variantOf&&item.measure);
  for(const row of rows){
    const trace=read(row.key);
    row.effort=effort(trace,read(row.variantOf).game,row.checkedAt);
  }
  return rows;
}

// Only explicitly archived, public comparisons. A local job's draft never
// enters the site build. Store the identical engine prefix just once.
export function writeReplays(list,folder){
  for(const {key,replay} of list){
    if(!replay?.sha256)continue;
    assert.match(key,/^[a-z0-9-]{1,48}$/);
    const name=key+'-'+replay.number+'.json';
    assert.ok(Number.isSafeInteger(replay.number));
    const {game}=JSON.parse(fs.readFileSync(path.join(worksDir,key+'.json'),'utf8'));
    const data=JSON.parse(fs.readFileSync(path.join(worksDir,'../../../docs/data/acceptance/replays',name),'utf8'));
    const pack={...game.pack,js:game.pack.js.slice(0,data.prefix)+data.suffix,css:data.css??game.pack.css};
    assert.equal(digest(JSON.stringify(pack)),replay.sha256,name+' 与操作检查时的运行包不符');
    fs.mkdirSync(folder,{recursive:true});
    fs.writeFileSync(path.join(folder,name),JSON.stringify({title:game.title,pack}));
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const list=JSON.parse(fs.readFileSync(path.join(worksDir,'index.json'),'utf8'));
  for(const item of measureCopies(list))console.log(item.key,JSON.stringify(item.effort));
}

// Rebuild a recorded intermediate text revision in memory. No repository
// checkout or evaluation of author code. Never accept an approximate patch.
export function revisionAt(original,events,number,base){
  const files=new Map(Object.entries(original.files));
  const edits=events.filter(e=>e.command==='diff'&&e.number<=number);
  assert.equal(edits.at(-1)?.number,number);
  for(const event of edits)for(const {file,op,patch,hash} of event.changed){
    if(op==='删除'){assert.ok(files.delete(file));continue;}
    let body;
    if(op==='新增'){
      assert.ok(!files.has(file));
      body=patch.split('\n').map(l=>{assert.ok(l.startsWith('+'));return l.slice(1);}).join('\n');
    }else{
      const old=files.get(file).body.split('\n'),next=[];
      let pos=0;
      for(const line of patch.split('\n')){
        if(!line)continue;
        const h=/^@@ -(\d+)(?:,(\d+))? \+\d+(?:,\d+)? @@/.exec(line);
        if(h){
          const begin=Number(h[1])-(h[2]==='0'?0:1);
          assert.ok(begin>=pos&&begin<=old.length);
          next.push(...old.slice(pos,begin));pos=begin;
        }else{
          assert.ok(/^[+ -]/.test(line),'仅能还原完整文本修改');
          if(line[0]!=='+')assert.equal(old[pos++],line.slice(1));
          if(line[0]!=='-')next.push(line.slice(1));
        }
      }
      body=next.concat(old.slice(pos)).join('\n');
    }
    assert.equal(digest(body),hash,file+' 还原校验失败');
    files.set(file,{body,size:Buffer.byteLength(body),hash,binary:false});
  }
  const delta=new Map(original.delta.map(c=>[c.file,c]));
  for(const event of edits)for(const c of event.changed)delta.set(c.file,c);
  return {base,delta:[...delta.values()],files:Object.fromEntries(files)};
}
