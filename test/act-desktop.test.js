import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {once} from 'node:events';
import R from '@dimforge/rapier3d-compat';
import {desktopServer} from '../scripts/desktop.mjs';
import {DESKTOP} from '../src/act/desktop.js';
import {ask,apply,checkDraft} from '../src/act/remake.js';
import {makeFirst} from '../src/act/first.js';

const web='https://coolnextai.github.io';
const desktop={desktop:true};
const messages=[{role:'system',content:'JSON'},{role:'user',content:'做一关'}];

test('the loopback studio rejects arbitrary origins, rebinding, unpaired tabs and non-message requests',async t=>{
  const seen=[];
  const server=desktopServer('/unused',{reply:async m=>{seen.push(m);return '{}';}});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const query=({origin=DESKTOP,host=new URL(DESKTOP).host,token='local',method='POST',url='/answer',body={messages}}={})=>
    new Promise((resolve,reject)=>{
      const q=http.request({hostname:'127.0.0.1',port:server.address().port,path:url,method,
        headers:{Origin:origin,Host:host,'Content-Type':'application/json','X-GLF-Desktop':token}},r=>{
        let result='';r.on('data',d=>{result+=d;});
        r.on('end',()=>resolve({status:r.statusCode,result,origin:r.headers['access-control-allow-origin']}));
      });
      q.on('error',reject);q.end(method==='POST'?JSON.stringify(body):undefined);
    });
  for(const invalid of [{origin:'null'},{origin:'https://example.org'},{host:'other.example.org'},{origin:web},{token:''},{method:'GET'}])
    assert.equal((await query(invalid)).status,403);
  for(const body of [{command:'exit'},{messages:[{role:'tool',content:'{}'}]},{}])
    assert.equal((await query({body})).status,400);
  assert.equal((await query({origin:web,method:'OPTIONS'})).status,204);
  assert.equal(seen.length,0);
  const popup=await query({url:'/connect',method:'GET'});
  assert.equal(popup.origin,undefined);
  const token=popup.result.match(/token:'([0-9a-f]{64})'/)?.[1];
  assert.ok(token);
  assert.equal((await query({origin:web,token})).status,200);
  assert.equal((await query()).status,200);
  assert.deepEqual(seen,[messages,messages]);
});

test('desktop disconnect never sends messages or a pairing to another provider',async()=>{
  const urls=[];
  const fetchImpl=async url=>{urls.push(url);throw Error('offline');};
  await assert.rejects(ask(desktop,messages,{fetchImpl}),/本机/);
  assert.deepEqual(urls,[DESKTOP+'/answer']);
});

test('recorded desktop studio run makes an original, changes just its title, and keeps the original intact',async()=>{
  await R.init();
  const record=JSON.parse(fs.readFileSync(new URL('../docs/data/acceptance/discovery/studio.json',import.meta.url)));
  const replies=[...record.raw,record.edit.raw];
  const fetchImpl=async(url,options)=>{
    assert.equal(url,DESKTOP+'/answer');
    assert.equal(options.headers.authorization,undefined);
    assert.deepEqual(Object.keys(JSON.parse(options.body)),['messages']);
    return Response.json({answer:replies.shift()});
  };
  const r=await makeFirst(R,{text:record.wish,key:desktop,inventRules:true,fetchImpl});
  assert.ok(r.game,r.why);
  assert.equal(r.report.provider,'desktop');
  assert.equal(r.report.calls,3);
  assert.doesNotMatch(JSON.stringify(r.report),/X-GLF-Desktop|sessionStorage/);
  const original=structuredClone(r.game);
  const edit=await ask(desktop,[{role:'user',content:record.edit.text}],{fetchImpl});
  const updated=apply('original',r.game,edit.changes);
  assert.ok(updated.game,updated.why);
  assert.equal(updated.game.camp.title,'河岸手记');
  assert.deepEqual(updated.game.camp.pieces,original.camp.pieces);
  assert.deepEqual(updated.game.camp.responses,original.camp.responses);
  assert.deepEqual(r.game,original);
  assert.deepEqual(checkDraft(R,'original',updated.game),[]);
  assert.equal(replies.length,0);
});

test('the paired stream delivers a real progress line before the final answer and stops on disconnect',async t=>{
  let release;
  const wait=new Promise(r=>{release=r;});
  let aborted;
  const cancel=new Promise(r=>{aborted=r;});
  const server=desktopServer('/unused',{reply:async(_,{signal,onTrace})=>{
    onTrace({command:'turn/start',detail:'已发出'});
    signal.addEventListener('abort',aborted,{once:true});
    await wait;
    return '{"title":"新游戏"}';
  }});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>{release();server.closeAllConnections();server.close();});
  const request=()=>http.request({hostname:'127.0.0.1',port:server.address().port,path:'/answer',method:'POST',
    headers:{Host:new URL(DESKTOP).host,Origin:DESKTOP,'Content-Type':'application/json','X-GLF-Desktop':'local',Accept:'application/x-ndjson'}});
  const q=request();q.end(JSON.stringify({messages}));
  const [r]=await once(q,'response');
  assert.match(r.headers['content-type'],/ndjson/);
  assert.equal(JSON.parse((await once(r,'data'))[0]).event.command,'turn/start');
  r.destroy();await cancel;
});
test('the desktop reader preserves fragmented Chinese events, terminal failures and truncated replies',async()=>{
  const trace=[],onTrace=e=>trace.push(e);
  const respond=text=>async(_,options)=>{
    assert.equal(options.headers.Accept,'application/x-ndjson');
    const bytes=new TextEncoder().encode(text);
    return new Response(new ReadableStream({start(c){
      for(let i=0;i<bytes.length;i+=2)c.enqueue(bytes.slice(i,i+2));
      c.close();
    }}),{headers:{'Content-Type':'application/x-ndjson'}});
  };
  const event={command:'thread/start',detail:'建立会话'};
  const first=JSON.stringify({event})+'\n';
  assert.deepEqual(await ask(desktop,messages,{onTrace,fetchImpl:respond(first+JSON.stringify({answer:'{"a":1}'})+'\n')}),{a:1});
  assert.deepEqual(trace,[event]);
  await assert.rejects(ask(desktop,messages,{onTrace,fetchImpl:respond(first+'{"why":"失败"}\n')}),/失败/);
  await assert.rejects(ask(desktop,messages,{onTrace,fetchImpl:respond(first)}),/中断/);
});

test('command activity exposes public method names and response size, never raw RPC data or private notifications',async t=>{
  const {desktopReply}=await import('../scripts/codex-desktop.mjs');
  const {PassThrough}=await import('node:stream');
  const {EventEmitter}=await import('node:events');
  const before=process.env.GLF_CODEX_DESKTOP;
  process.env.GLF_CODEX_DESKTOP=process.execPath;
  t.after(()=>{if(before)process.env.GLF_CODEX_DESKTOP=before;else delete process.env.GLF_CODEX_DESKTOP;});
  const events=[];
  const reply=await desktopReply(messages,{onTrace:e=>events.push(e),timeout:3000,launch:()=>{
    const child=new EventEmitter();
    child.stdin=new PassThrough();child.stdout=new PassThrough();
    child.kill=()=>child.emit('close');
    const send=obj=>child.stdout.write(JSON.stringify(obj)+'\n');
    child.stdin.on('data',buf=>{
      const {id,params}=JSON.parse(buf);
      if(id===1)send({id,result:{}});
      if(id===2)send({id,result:{account:{type:'chatgpt',email:'private-account'}}});
      if(id===3){
        assert.deepEqual(params.environments,[]);
        assert.equal(params.isolatedDynamicTools,true);
        send({id,result:{thread:{id:'private-id'}}});
      }
      if(id===4){
        const p={threadId:'private-id'};
        send({method:'item/reasoning/textDelta',params:{...p,delta:'private-fields'}});
        send({method:'item/agentMessage/delta',params:{...p,delta:'private-body'}});
        send({method:'item/completed',params:{...p,item:{type:'agentMessage',text:'{"ok":true}'}}});
        send({method:'turn/completed',params:{...p,turn:{status:'completed'}}});
      }
    });
    return child;
  }});
  assert.equal(reply,'{"ok":true}');
  assert.doesNotMatch(JSON.stringify(events),/private|reasoning|glf-session-/);
  assert.ok(events.some(e=>e.command==='turn/start'));
  assert.ok(events.some(e=>e.command==='item/agentMessage/delta' && e.detail.includes('12')));
});
