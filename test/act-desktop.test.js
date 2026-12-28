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
  let sessions=0,closed=0;
  const server=desktopServer('/unused',{reply:async m=>{seen.push(m);return '{}';},
    createSession:()=>{
      const current=++sessions;
      return {ask:async()=>String(current),close:()=>{closed++;}};
    }});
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
  const a=JSON.parse((await query({body:{messages,begin:true}})).result);
  const b=JSON.parse((await query({body:{messages,begin:true}})).result);
  assert.equal(a.answer,'1');
  assert.equal(b.answer,'2');
  assert.notEqual(a.continuation,b.continuation);
  const body={messages,continuation:a.continuation};
  assert.equal((await query({body,origin:web,token})).status,409);
  assert.equal((await query({body:{messages,continuation:'untrusted-id'}})).status,409);
  const next=JSON.parse((await query({body})).result);
  assert.equal(next.answer,'1');
  assert.notEqual(a.continuation,next.continuation);
  assert.equal((await query({body})).status,409);
  server.cancelAll();
  assert.equal(closed,2);
  assert.equal((await query({body:{messages,continuation:next.continuation}})).status,409);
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
  const continuation='a'.repeat(64);
  const fetchImpl=async(url,options)=>{
    assert.equal(url,DESKTOP+'/answer');
    assert.equal(options.headers.authorization,undefined);
    const {messages:input,...rest}=JSON.parse(options.body);
    assert.ok(input.length);
    assert.deepEqual(rest,replies.length===4?{begin:true}:replies.length===1?{}:{continuation});
    return Response.json({answer:replies.shift(),continuation});
  };
  const r=await makeFirst(R,{text:record.wish,key:desktop,inventRules:true,fetchImpl});
  assert.ok(r.game,r.why);
  assert.equal(r.report.provider,'desktop');
  assert.equal(r.report.calls,3);
  assert.deepEqual(desktop,{desktop:true});
  assert.ok(!JSON.stringify(r.report).includes(continuation));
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

test('one durable thread per creation, verifies the selected configuration and streams only public activity',async t=>{
  const {desktopSession}=await import('../scripts/codex-desktop.mjs');
  const {PassThrough}=await import('node:stream');
  const {EventEmitter}=await import('node:events');
  const before=process.env.GLF_CODEX_DESKTOP;
  process.env.GLF_CODEX_DESKTOP=process.execPath;
  t.after(()=>{if(before)process.env.GLF_CODEX_DESKTOP=before;else delete process.env.GLF_CODEX_DESKTOP;});
  const events=[],calls=[];
  const model='selected',effort='max';
  const thread={id:'record',model,reasoningEffort:effort,ephemeral:false};
  let extraTools=false,pause=false,write;
  const launch=(_,args)=>{
    assert.ok(args.includes('shell_tool')&&args.includes('unified_exec'));
    const child=new EventEmitter();
    child.stdin=new PassThrough();child.stdout=new PassThrough();
    child.kill=()=>child.emit('close');
    const send=obj=>child.stdout.write(JSON.stringify(obj)+'\n');
    child.stdin.on('data',buf=>{
      const {id,method,params}=JSON.parse(buf);
      calls.push(method);
      if(id==null)return;
      const results={
        'account/read':{account:{type:'chatgpt',email:'private-account'}},
        'model/list':{data:[{model,isDefault:true,supportedReasoningEfforts:[{reasoningEffort:effort}]}]},
        'config/read':{config:{mcp_servers:{external:{}}}},
        'thread/start':{thread,model,reasoningEffort:effort,instructionSources:[]},
        'mcpServerStatus/list':{data:[{tools:extraTools?{test:{}}:{}}]},
        'thread/read':{thread:{...thread,status:{type:'active'}}},
      };
      if(method==='thread/start'){
        assert.deepEqual(params.environments,[]);
        assert.equal(params.ephemeral,false);
        assert.equal(params.cwd,process.cwd());
        assert.equal(params.projectId,undefined);
        assert.equal(params.allowProviderModelFallback,false);
        assert.equal(params.config.project_doc_max_bytes,0);
        assert.equal(params.config.mcp_servers.external.enabled,false);
        assert.equal(params.model,model);
        assert.equal(params.config.model_reasoning_effort,effort);
      }
      send({id,result:results[method]||{}});
      if(method==='turn/start'){
        assert.equal(params.effort,effort);
        assert.equal(params.model,model);
        assert.equal(params.threadId,thread.id);
        assert.equal(params.input[0].text,'做一关\nJSON');
        if(pause){write=send;return;}
        const p={threadId:thread.id};
        send({method:'item/reasoning/textDelta',params:{...p,delta:'private-fields'}});
        send({method:'item/agentMessage/delta',params:{...p,delta:'private-body'}});
        send({method:'item/completed',params:{...p,item:{type:'agentMessage',text:'{"ok":true}'}}});
        send({method:'turn/completed',params:{...p,turn:{status:'completed'}}});
      }
    });
    return child;
  };
  const session=desktopSession({launch,model,effort});
  const options={onTrace:e=>events.push(e),timeout:3000};
  for(let i=0;i<2;i++)assert.equal(await session.ask(messages,options),'{"ok":true}');
  session.close();
  const count=method=>calls.filter(m=>m===method).length;
  assert.equal(count('thread/start'),1);
  assert.equal(count('thread/name/set'),1);
  assert.equal(count('thread/read'),2);
  assert.doesNotMatch(JSON.stringify(events),/private|reasoning|glf-session-/);
  assert.ok(events.some(e=>e.threadId===thread.id && e.model===model && e.effort===effort));
  assert.ok(events.some(e=>e.command==='item/agentMessage/delta' && e.detail.includes('12')));
  await assert.rejects(desktopSession({launch,model:'missing',effort}).ask(messages,options),/不支持/);
  await assert.rejects(desktopSession({launch,model,effort:'missing'}).ask(messages,options),/不支持/);
  extraTools=true;
  await assert.rejects(desktopSession({launch,model,effort}).ask(messages,options),/外部工具/);
  assert.equal(count('turn/start'),2);
  extraTools=false;pause=true;
  t.mock.timers.enable({apis:['setInterval','setTimeout']});
  const controller=new AbortController();
  const delayed=desktopSession({launch,model,effort}).ask(messages,{...options,signal:controller.signal,timeout:20000});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(count('turn/start'),3);
  t.mock.timers.tick(15000);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(count('thread/read'),3);
  assert.match(events.at(-1).detail,/仍在运行/);
  write({method:'item/agentMessage/delta',params:{threadId:thread.id,delta:'继续输出'}});
  await new Promise(resolve=>setImmediate(resolve));
  t.mock.timers.tick(6000);
  await new Promise(resolve=>setImmediate(resolve));
  controller.abort();
  await assert.rejects(delayed,/已停止/);
  t.mock.timers.tick(30000);
  assert.equal(count('thread/read'),3);
  const silent=desktopSession({launch,model,effort}).ask(messages,{...options,timeout:20000});
  await new Promise(resolve=>setImmediate(resolve));
  t.mock.timers.tick(15000);
  await new Promise(resolve=>setImmediate(resolve));
  // An active status by itself must not reset the output timer.
  t.mock.timers.tick(5000);
  await assert.rejects(silent,/超时/);
});
